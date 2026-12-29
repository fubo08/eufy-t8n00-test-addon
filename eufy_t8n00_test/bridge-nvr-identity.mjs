// Gives each camera's stream client its own app id and signalling login at the station, applied while the
// add-on is built. All clients share the account's app id otherwise, and the T8N00 NVR ends the running live view
// when a call comes in under the same one. The cloud session stays shared: no second login to the account.
// The text must occur exactly once: with another bridge version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
    'import { EufyMega, FileSessionStore, LoginStatus, ConsoleLogger } from "@mega-yfue/eufy-sdk";',
    'import { createHash } from "node:crypto";\nimport { EufyMega, FileSessionStore, LoginStatus, ConsoleLogger } from "@mega-yfue/eufy-sdk";',
  ],
  [
    "const createStreamClient = (cfg) => new EufyMega(streamClientOptions(cfg));",
    `export const createStreamClient = (cfg, sn) => {
  const client = new EufyMega(streamClientOptions(cfg));
  const deps = client.rtc?.deps;
  if (!deps?.appId || !deps.tokens) throw new Error("this SDK keeps its RTC app id elsewhere");
  const tokens = new Map();
  deps.appId = createHash("md5").update(\`\${deps.appId}:\${sn}\`).digest("hex").slice(0, 16);
  deps.tokens = { get: (station) => tokens.get(station), set: (station, token) => void tokens.set(station, token) };
  return client;
};`,
  ],
  ["const client = create(cfg);", "const client = create(cfg, sn);"],
];
let text = fs.readFileSync(file, "utf8");
for (const [from, to] of edits) {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
  text = text.replace(from, () => to);
}
fs.writeFileSync(file, text);
console.log(`patched ${file}`);
