"""Run isolated RTC checks and restore my normal bridge. Created with Codex."""
from datetime import datetime
import json
import os
from pathlib import Path
import time
import urllib.request

MAIN = "b8ab9abc_eufy_t8n00_test"


def call(slug, action, body=None):
    request = urllib.request.Request(
        f"http://supervisor/addons/{slug}/{action}",
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ["SUPERVISOR_TOKEN"],
                 "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        result = json.load(response)
    if result.get("result") != "ok":
        raise RuntimeError("supervisor_request_failed")
    return result.get("data")


def outcome(slug, profile, started):
    request = urllib.request.Request(
        f"http://supervisor/addons/{slug}/logs",
        headers={"Authorization": "Bearer " + os.environ["SUPERVISOR_TOKEN"]},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        lines = response.read().decode("utf-8", errors="replace").splitlines()
    prefix = "[native-rtc-qualification] "
    for line in reversed(lines):
        if prefix not in line:
            continue
        result, _ = json.JSONDecoder().raw_decode(line.partition(prefix)[2])
        result_profile = "sdk" + result["phase"][0].upper() + result["phase"][1:]
        if result_profile != profile or datetime.fromisoformat(result["started"]).timestamp() < started:
            continue
        return {
            "status": result["status"],
            "sessionFileExists": result.get("sessionFileExists", False),
            "video": any(run["decodedVideoFrames"] > 0 for run in result["runs"]),
        }
    raise RuntimeError("missing_probe_result")


def run(slug, profile):
    phase = {"profile": profile, "started": time.time()}
    report["phases"].append(phase)
    if profile:
        call(slug, "options", {"options": dict(before["options"], qualification_profile=profile)})
    call(slug, "start", {})
    deadline = time.monotonic() + 175
    while time.monotonic() < deadline:
        time.sleep(2)
        if call(slug, "info")["state"] != "started":
            phase["finished"] = time.time()
            phase.update(outcome(slug, profile, phase["started"]))
            return phase
    call(slug, "stop", {})
    raise TimeoutError("probe_deadline")


before = call(MAIN, "info")
assert before["version"] == "0.3.78" and before["state"] == "started"
assert before["options"]["qualification_profile"] == "combined78"
report = {"artifact": os.environ["QUALIFICATION_ARTIFACT"], "phases": []}
try:
    call(MAIN, "options", {"watchdog": False})
    call(MAIN, "stop", {})
    cold = run(MAIN, "sdkPersistCold")
    if cold["sessionFileExists"]:
        time.sleep(5)
        resumed = run(MAIN, "sdkPersistRestored")
        if resumed["sessionFileExists"] and (cold["video"] or resumed["video"]):
            time.sleep(5)
            run(MAIN, "sdkPersistPair")
finally:
    if call(MAIN, "info")["state"] == "started":
        call(MAIN, "stop", {})
    call(MAIN, "options", {"options": before["options"], "boot": before["boot"], "watchdog": before["watchdog"]})
    call(MAIN, "start", {})
    after = call(MAIN, "info")
    report["restored"] = after["state"] == "started" and after["options"]["qualification_profile"] == "combined78"
    Path("/tmp/eufy-review-078.json").write_text(json.dumps(report))
