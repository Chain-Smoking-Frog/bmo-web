import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";

import { defineNuxtModule } from "nuxt/kit";

// The files a live talk's voice detector loads while it runs, served from the console's own address under
// `/live-talk/` (docs/web.md, 「Live talk」): its audio worklet and model, and the runtime that runs the model.
export default defineNuxtModule({
  meta: { name: "live-talk-assets" },
  setup(_, nuxt) {
    const detector = createRequire(import.meta.url).resolve("@ricky0123/vad-web");
    const runtime = createRequire(detector);
    const files = [
      join(dirname(detector), "vad.worklet.bundle.min.js"),
      join(dirname(detector), "silero_vad_v5.onnx"),
      runtime.resolve("onnxruntime-web/ort-wasm-simd-threaded.mjs"),
      runtime.resolve("onnxruntime-web/ort-wasm-simd-threaded.wasm")
    ];
    const dir = join(nuxt.options.buildDir, "live-talk");

    // `nuxi build` clears the build folder after the modules are set up, so the copies are made once it has.
    nuxt.hook("build:before", () => {
      mkdirSync(dir, { recursive: true });

      for (const file of files) copyFileSync(file, join(dir, basename(file)));
    });

    nuxt.options.nitro.publicAssets ??= [];
    nuxt.options.nitro.publicAssets.push({ dir, baseURL: "/live-talk", maxAge: 0 });
  }
});
