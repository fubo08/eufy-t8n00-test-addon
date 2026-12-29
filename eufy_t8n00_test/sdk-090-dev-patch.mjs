// Corrections to the installed eufy SDK 0.9.0-beta.18 for the T8N00, applied while the add-on is built.
//
// 1. Audio frames carry the NVR's own timestamp, as in https://github.com/mega-yfue/eufy-sdk/pull/955 (open).
// 2. With EUFY_AV_CLOCK_LOG=1, one line a second compares the video and audio timestamps of a live view.
// 3. Each camera's live view runs on a client of its own: login, app id and data channel (see
//    sdk-080-live-patch.mjs, whose other corrections this SDK already has).
//
// Each text must occur exactly once: with another SDK version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
    "const data = payload && this.untrail(payload)?.data;",
    "const trailed = payload && this.untrail(payload);\n    const data = trailed?.data;",
  ],
  [
    'if (isAdts(plain))\n      this.emit("audio", { codec: "aac-lc", data: plain });',
    'const sourceTimestamp = trailed?.ms;\n    this.clockLog("audio", sourceTimestamp);\n    if (isAdts(plain))\n      this.emit("audio", { codec: "aac-lc", data: plain, sourceTimestamp });',
  ],
  [
    'this.emit("audio", { codec: "aac-eld", data: plain, config: AAC_ELD_AUDIO_SPECIFIC_CONFIG });',
    'this.emit("audio", { codec: "aac-eld", data: plain, config: AAC_ELD_AUDIO_SPECIFIC_CONFIG, sourceTimestamp });',
  ],
  [
    'this.emit("video", { codec, data, keyframe, width: 0, height: 0, sourceTimestamp: trailed.ms });\n  }',
    `this.clockLog("video", trailed.ms);
    this.emit("video", { codec, data, keyframe, width: 0, height: 0, sourceTimestamp: trailed.ms });
  }
  clockLog(kind, ms) {
    if (process.env.EUFY_AV_CLOCK_LOG !== "1")
      return;
    const now = Date.now();
    const c = this.clock ??= { id: Math.random().toString(36).slice(2, 6), at: now, video: { n: 0, none: 0, back: 0 }, audio: { n: 0, none: 0, back: 0 } };
    const k = c[kind];
    k.n++;
    if (ms === void 0)
      k.none++;
    else {
      if (k.ms !== void 0 && ms < k.ms)
        k.back++;
      k.first ??= { ms, now };
      k.ms = ms;
      k.now = now;
    }
    if (now - c.at < 1e3)
      return;
    c.at = now;
    const show = (s) => s.ms === void 0 ? \`n=\${s.n} none=\${s.none}\` : \`n=\${s.n} none=\${s.none} back=\${s.back} clock+\${s.ms - s.first.ms} wall+\${s.now - s.first.now} behind=\${s.now - s.ms}\`;
    const gap = c.video.ms === void 0 || c.audio.ms === void 0 ? "-" : c.audio.ms - c.video.ms;
    console.log(\`[av-clock] \${c.id} video \${show(c.video)} | audio \${show(c.audio)} | audio-video=\${gap}\`);
  }`,
  ],
  [
    "  mediaProviderFor(route) {\n    return {\n      live: (opts) => this.withLiveSource(",
    "  mediaProviderFor(camera) {\n    const lane = this.deps.sessionPerCamera && camera.attached ? `${camera.stationSn}/${camera.cameraSn}` : void 0;\n    const route = { ...camera, lane };\n    return {\n      live: (opts) => this.withLiveSource(",
  ],
  [
    "station(route) {\n    const sn = route.stationSn;\n    const known = this.stations.get(sn);",
    "station(route) {\n    const sn = route.stationSn;\n    const key = route.lane ?? sn;\n    const known = this.stations.get(key);",
  ],
  [
    "appId: this.deps.appId,",
    'appId: route.lane ? createHash("md5").update(`${this.deps.appId}:${key}`).digest("hex").slice(0, 16) : this.deps.appId,',
  ],
  ["token: this.deps.tokens?.get(sn),", "token: this.deps.tokens?.get(key),"],
  ["this.deps.tokens?.set(sn, t)", "this.deps.tokens?.set(key, t)"],
  [
    "if (this.stations.get(sn) === st)\n          this.stations.delete(sn);",
    "if (this.stations.get(key) === st)\n          this.stations.delete(key);",
  ],
  ["this.stations.set(sn, st);", "this.stations.set(key, st);"],
  [
    "const st = this.stations.get(sn);\n        const sent2",
    "const st = this.stations.get(route.lane ?? sn);\n        const sent2",
  ],
  ["const parent = lenses ? route.cameraSn : sn;", "const parent = lenses ? route.cameraSn : route.lane ?? sn;"],
];
let text = fs.readFileSync(file, "utf8");
for (const [from, to] of edits) {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
  text = text.replace(from, () => to);
}
fs.writeFileSync(file, text);
console.log(`patched ${edits.length} places in ${file}`);
