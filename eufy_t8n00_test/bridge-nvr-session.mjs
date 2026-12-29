// Runs the live views of T8N00 cameras on the bridge's control client, applied while the add-on is built.
// The text must occur exactly once: with another bridge version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const from = "  const isOwnStation = (sn) => Boolean(eufy && sn && eufy.deviceState?.(sn)?.stationSn === sn);";
const to = [
  "  // A T8N00 NVR drops a client's data channel, and then its live view, when further clients of the account",
  "  // connect: with one client per camera they push each other out. The SDK runs its cameras side by side on",
  "  // one client (`sessionPerCamera`), so they share the control client as a standalone camera does.",
  "  const isOwnStation = (sn) => {",
  "    const stationSn = eufy && sn ? eufy.deviceState?.(sn)?.stationSn : undefined;",
  "    return (",
  "      typeof stationSn === \"string\" && stationSn !== \"\" && (stationSn === sn || stationSn.startsWith(\"T8N00\"))",
  "    );",
  "  };",
].join("\n");
const text = fs.readFileSync(file, "utf8");
const found = text.split(from).length - 1;
if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
fs.writeFileSync(file, text.replace(from, () => to));
console.log(`patched ${file}`);
