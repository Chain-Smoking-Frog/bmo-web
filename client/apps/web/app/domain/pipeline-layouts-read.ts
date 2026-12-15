import { failureText } from "bmo-ui/app/domain/errors";

import { layoutOf, readLayouts, withLayout, withoutLayout } from "./pipeline-layouts";

import type { Positions } from "./pipeline-graph";
import type { PipelineLayouts } from "./pipeline-layouts";

// The layouts as the pipeline screen reads them: read once, then written whole after each change. A change shows at
// once and goes back where the server refuses it; a read that fails is no layouts, and the first save writes over
// what the server holds, which is why a write waits for the read to end.
const ADDRESS = "/api/tab-states/pipeline-layouts";

let queue: Promise<void> = Promise.resolve();
let reading: Promise<void> | null = null;

export function usePipelineLayouts() {
  const { t } = useI18n();
  const layouts = useState<PipelineLayouts>("pipeline-layouts", () => ({}));
  const settled = useState<boolean>("pipeline-layouts-settled", () => false);
  const failure = useState<string>("pipeline-layouts-failure", () => "");

  function read(): Promise<void> {
    if (settled.value) return Promise.resolve();

    reading ??= (async () => {
      try {
        layouts.value = readLayouts((await $fetch<{ state: unknown }>(ADDRESS)).state);
      } catch {
        layouts.value = {};
      }

      settled.value = true;
      reading = null;
    })();

    return reading;
  }

  function write(change: (layouts: PipelineLayouts) => PipelineLayouts): Promise<void> {
    failure.value = "";
    queue = queue.then(async () => {
      await read();

      const before = layouts.value;

      layouts.value = change(before);

      try {
        await $fetch(ADDRESS, { method: "PUT", body: { state: layouts.value } });
      } catch (error) {
        layouts.value = before;
        failure.value = failureText(error, t("pipelines.error.layout_failed"));
      }
    });

    return queue;
  }

  return {
    layouts,
    failure,
    read,
    placesOf: (pipeline: string): Positions => layoutOf(layouts.value, pipeline),
    keep: (pipeline: string, positions: Positions) => write((kept) => withLayout(kept, pipeline, positions)),
    drop: (pipeline: string) => write((kept) => withoutLayout(kept, pipeline))
  };
}
