import { statSync } from "node:fs";
import { join, resolve } from "node:path";

// Fails a production build whose output lacks a file the console loads by its address while it runs
// (docs/web.md, 「Live talk」). The names stand here by themselves, so the check holds whatever puts the files there.
const FILES = [
  "live-talk/vad.worklet.bundle.min.js",
  "live-talk/silero_vad_v5.onnx",
  "live-talk/ort-wasm-simd-threaded.mjs",
  "live-talk/ort-wasm-simd-threaded.wasm"
];
const served = resolve(process.env.BMO_WEB_OUTPUT_DIR ?? ".output", "public");
const missing = FILES.filter((file) => !statSync(join(served, file), { throwIfNoEntry: false })?.size);

for (const file of missing) console.error(`the build lacks ${join(served, file)}`);

if (missing.length > 0) process.exit(1);
