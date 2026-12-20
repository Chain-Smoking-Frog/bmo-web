import { clockUnder, dayKey } from "bmo-ui/app/domain/time";

import { usePolling } from "./polling";

import type { PeakRestView } from "#shared/peak-rest";
import type { Translate } from "#shared/wording";
import type { Ref } from "vue";

// How often the agents resting at peak hours are read again while a tab showing them is seen; no stream the console
// holds carries a peak's beginning or its end.
const PEAK_REST_MS = 30_000;

/** The agents resting at peak hours, read under one key and again on its own clock; `refresh` reads it again after a
 * change. The last answer read stays through a later read that fails. */
export function usePeakRest(): { data: Readonly<Ref<PeakRestView | null>>; refresh: () => Promise<void> } {
  const read = useFetch<PeakRestView>("/api/peak-rest", { key: "peak-rest", lazy: true, server: false });
  const held = shallowRef<PeakRestView | null>(read.data.value ?? null);

  watch(read.data, (answer) => {
    if (answer != null) held.value = answer;
  });

  usePolling(() => {
    if (document.visibilityState === "visible") void read.refresh();
  }, PEAK_REST_MS);

  return { data: held, refresh: read.refresh };
}

/** The peak rest's mark for one agent at `now` in epoch seconds, until when; none where it does not rest. */
export function peakMarkOf(t: Translate, peak: PeakRestView | null, name: string, now: number): string | null {
  const until = peak?.until[name];

  return until === undefined || until <= now ? null : t("live.label.agent_peak_resting", { until: clockUnder(until, dayKey(now)) });
}
