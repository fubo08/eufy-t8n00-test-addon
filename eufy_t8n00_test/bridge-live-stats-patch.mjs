// Measuring aid, off unless EUFY_LIVE_STATS=1: every 5 s one line per paced feed with how unevenly its frames arrived
// and how evenly they went out. It changes nothing in the media path. Bridge issue 221.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
    `  let timer;
  const bytes = new Transform({`,
    `  let timer;
  const s = process.env.EUFY_LIVE_STATS === "1" ? { n: 0, late: 0, gapIn: 0, gapOut: 0, hold: 0 } : undefined;
  const sent = (item) => {
    const now = Date.now();
    s.n++;
    if (s.in) s.gapIn = Math.max(s.gapIn, item.timestampMs - s.in);
    if (s.out) s.gapOut = Math.max(s.gapOut, now - s.out);
    s.hold = Math.max(s.hold, now - item.timestampMs);
    s.in = item.timestampMs;
    s.out = now;
    s.at ??= now;
    if (now - s.at < 5000) return;
    const kind = item.frame.codec === "aac-lc" ? "audio" : "video";
    console.log(\`[live-paced] \${kind} n=\${s.n} gap in=\${s.gapIn}ms out=\${s.gapOut}ms hold=\${s.hold}ms late=\${s.late} sync=\${now - item.frame.sourceTimestamp}\`);
    Object.assign(s, { at: now, n: 0, late: 0, gapIn: 0, gapOut: 0, hold: 0 });
  };
  const bytes = new Transform({`,
  ],
  [
    `      const wait = dueAt(item) - Date.now();
      if (wait > 0) timer = setTimeout(done, wait, null, item.frame.data);`,
    `      const wait = dueAt(item) - Date.now();
      if (s) {
        if (wait < 0) s.late++;
        const go = done;
        done = (...args) => (sent(item), go(...args));
      }
      if (wait > 0) timer = setTimeout(done, wait, null, item.frame.data);`,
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
