// Three small corrections to the installed eufy SDK 0.8.0 for the T8N00, applied while the add-on is built.
//
// 1. The NVR acknowledges a data-channel candidate with the plain JSON it was sent. The SDK only reads a
//    base64 answer, so it never sees the acknowledgement and repeats every candidate for as long as the
//    call lasts. Read the plain form first and the base64 form after it.
// 2. A refused live start and one that was never answered end in the same message. Name the NVR's code.
//
// 3. Each camera's live call is placed on a signalling login and under an app id of its own. Either alone was
//    measured and is not enough: a second view still ended the first. Its data channel is its own as well.
//
// Each text must occur exactly once: with another SDK version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
    'const text2 = base64 ? Buffer.from(raw, "base64").toString() : raw;',
    'const text2 = base64 && !raw.trimStart().startsWith("{") ? Buffer.from(raw, "base64").toString() : raw;',
  ],
  [
    "if (r !== -1)\n        return false;",
    "if (r !== -1) {\n        this.refusal = r;\n        return false;\n      }",
  ],
  [
    'this.fail(new Error("rtc pm live: start not answered"));',
    'this.fail(new Error(this.refusal === void 0 ? "rtc pm live: start not answered" : `rtc pm live: start refused (${this.refusal})`));',
  ],
  [
    "station(route) {\n    const sn = route.stationSn;\n    const known = this.stations.get(sn);",
    "station(route, key = route.stationSn) {\n    const sn = route.stationSn;\n    const known = this.stations.get(key);",
  ],
  [
    "token: this.deps.tokens?.get(sn),",
    "token: this.deps.tokens?.get(key),",
  ],
  [
    "this.deps.tokens?.set(sn, t)",
    "this.deps.tokens?.set(key, t)",
  ],
  [
    "if (this.stations.get(sn) === st)\n          this.stations.delete(sn);",
    "if (this.stations.get(key) === st)\n          this.stations.delete(key);",
  ],
  [
    "this.stations.set(sn, st);",
    "this.stations.set(key, st);",
  ],
  [
    "const st = this.station(route);\n    await this.loggedIn(sn, st, AbortSignal",
    "const st = this.caller(route);\n    const caller = st;\n    await this.loggedIn(sn, caller, AbortSignal",
  ],
  [
    "this.pmStream(route, st, live,",
    "this.pmStream(route, st, caller, live,",
  ],
  [
    "  pmStream(route, st, live, entryType, view) {",
    "  caller(route) {\n    const { stationSn, cameraSn } = route;\n    return this.station(route, this.deps.sessionPerCamera && route.attached ? `${stationSn}/${cameraSn}` : stationSn);\n  }\n  pmStream(route, st, caller, live, entryType, view) {",
  ],
  [
    "login = st.logins;\n      const call = st.signal.call(RtcCallType.PM);",
    "login = caller.logins;\n      const call = caller.signal.call(RtcCallType.PM);",
  ],
  [
    "?? pmIce)(st.signal,",
    "?? pmIce)(caller.signal,",
  ],
  [
    "redial: () => this.lost(st, login) ? this.loggedIn(sn, st,",
    "redial: () => this.lost(caller, login) ? this.loggedIn(sn, caller,",
  ],
  [
    "st.signal.hangup(placed.call.uuid);",
    "caller.signal.hangup(placed.call.uuid);",
  ],
  [
    "appId: this.deps.appId,",
    "appId: key === sn ? this.deps.appId : createHash(\"md5\").update(`${this.deps.appId}:${route.cameraSn}`).digest(\"hex\").slice(0, 16),",
  ],
];
let text = fs.readFileSync(file, "utf8");
for (const [from, to] of edits) {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
  text = text.replace(from, () => to);
}
fs.writeFileSync(file, text);
console.log(`patched ${edits.length} places in ${file}`);
