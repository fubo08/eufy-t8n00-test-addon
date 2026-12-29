// Two small corrections to the installed eufy SDK 0.8.0 for the T8N00, applied while the add-on is built.
//
// 1. The NVR acknowledges a data-channel candidate with the plain JSON it was sent. The SDK only reads a
//    base64 answer, so it never sees the acknowledgement and repeats every candidate for as long as the
//    call lasts. Read the plain form first and the base64 form after it.
// 2. A refused live start and one that was never answered end in the same message. Name the NVR's code.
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
];
let text = fs.readFileSync(file, "utf8");
for (const [from, to] of edits) {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
  text = text.replace(from, () => to);
}
fs.writeFileSync(file, text);
console.log(`patched ${edits.length} places in ${file}`);
