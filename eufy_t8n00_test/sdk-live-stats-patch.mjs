// Measuring aid, off unless EUFY_LIVE_STATS=1: every 5 s one line per RTC live view with what arrived, what is missing
// in the RTP sequence, and the longest pause between packets. It changes nothing in the media path.
//
// Each text must occur exactly once: with another SDK version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
    `  onDatagram(p) {
    if (p.length < 12)
      return;
    const pt = p[1] & 127;
`,
    `  onDatagram(p) {
    if (p.length < 12)
      return;
    const pt = p[1] & 127;
    if (process.env.EUFY_LIVE_STATS === "1")
      this.liveStats(p, pt);
`,
  ],
  [
    `  onAudio(packet) {
    const payload = rtpPayload(packet);
`,
    `  liveStats(p, pt) {
    const now = Date.now();
    if (!globalThis.eufyLoop) {
      globalThis.eufyLoop = { max: 0, at: now };
      setInterval(() => {
        const t = Date.now();
        eufyLoop.max = Math.max(eufyLoop.max, t - eufyLoop.at - 50);
        eufyLoop.at = t;
      }, 50).unref();
    }
    const fresh = () => ({ n: 0, bytes: 0, lost: 0, late: 0, pause: 0, bad: 0 });
    const s = this.stats ??= { id: Math.random().toString(36).slice(2, 6), at: now, t0: now, a: fresh(), v: fresh(), other: {}, last: {}, seq: {}, units: 0, drops: 0 };
    const kind = pt === AUDIO_PT ? "a" : VIDEO_PT[pt] ? "v" : void 0;
    if (kind) {
      const k = s[kind];
      const seq = p.readUInt16BE(2);
      k.n++;
      k.bytes += p.length;
      if (s.seq[kind] !== void 0) {
        const ahead = seq - s.seq[kind] & 65535;
        if (ahead === 0 || ahead >= 32768)
          k.late++;
        else {
          k.lost += ahead - 1;
          s.seq[kind] = seq;
        }
        k.pause = Math.max(k.pause, now - s.last[kind]);
      } else
        s.seq[kind] = seq;
      s.last[kind] = now;
      if (kind === "a") {
        const payload = rtpPayload(p);
        if (!payload || !this.untrail(payload))
          k.bad++;
      }
    } else
      s.other[pt] = (s.other[pt] ?? 0) + 1;
    if (now - s.at < 5e3)
      return;
    const v = this.video;
    const drops = v.channel + v.tag + v.waitKey + [...this.units.values()].reduce((n, u) => n + u.dropped, 0);
    const show = (k, name) => \`\${k.n} pkt \${Math.round(k.bytes * 8 / (now - s.at))} kbit/s lost=\${k.lost} late=\${k.late} pause=\${Math.max(k.pause, s.last[name] ? now - s.last[name] : 0)}ms\`;
    const path3 = this.agent.connected ? this.agent.peerPath : {};
    console.log(\`[live-stats] ch\${this.startCommand?.channel} \${s.id} t=\${Math.round((now - s.t0) / 1e3)}s \${path3.route}/\${path3.peerLocal ? "lan" : "wan"} audio \${show(s.a, "a")} bad=\${s.a.bad} | video \${show(s.v, "v")} units=\${v.units - s.units} dropped=\${drops - s.drops} | other=\${JSON.stringify(s.other)} loop=\${eufyLoop.max}ms\`);
    Object.assign(s, { at: now, a: fresh(), v: fresh(), other: {}, units: v.units, drops });
    eufyLoop.max = 0;
  }
  onAudio(packet) {
    const payload = rtpPayload(packet);
`,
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
