// Wires person-trace.mjs into the bridge in the current directory. Each text must occur exactly once, so the build stops
// instead of half patching another bridge version.
import fs from "node:fs";

const edits = [
  ["server.mjs", `import { createPersonHistory } from "./src/nvr-person-history.mjs";\n`, `import { createPersonHistory } from "./src/nvr-person-history.mjs";\nimport { startPersonTrace } from "./src/person-trace.mjs";\n`],
  ["server.mjs", `// ── SDK event wiring ─`, `startPersonTrace(ctx);\n\n// ── SDK event wiring ─`],
  ["src/nvr-person-history.mjs", `          entry.until = Date.now() + READ_MS;\n`, `          entry.until = Date.now() + READ_MS;\n          ctx.personTrace?.read(records);\n`],
];
for (const [file, from, to] of edits) {
  const text = fs.readFileSync(file, "utf8");
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`${file}: expected this text once, found it ${found} times: ${from}`);
  fs.writeFileSync(file, text.replace(from, () => to));
}
fs.copyFileSync(new URL("./person-trace.mjs", import.meta.url), "src/person-trace.mjs");
