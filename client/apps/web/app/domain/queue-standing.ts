import { usePolling } from "./polling";

import type { QueueReason, QueueStandingView } from "#shared/types";
import type { Ref } from "vue";

// How often the queue's standing is read again while a board showing it stands and the browser tab is seen. It is
// the agency's own look at its queue, read again on its clock, not one kept between them.
const STANDING_MS = 10_000;

/** The queue's standing, read under one key by every part that shows it and read again on its own clock. A seat's
 * reason is read by its key, an item's by its number; where the agency has nothing to say the maps stand empty.
 * The words a reason earns stand in `#shared/queue-standing`, which the board's own search reads the same way. */
export function useQueueStanding(): {
  items: Readonly<Ref<Record<number, QueueReason>>>;
  agents: Readonly<Ref<Record<string, QueueReason>>>;
  readAt: Readonly<Ref<number | null>>;
} {
  const read = useFetch<QueueStandingView>("/api/queue-standing", { key: "queue-standing", lazy: true, server: false });
  const held = shallowRef<QueueStandingView>(read.data.value ?? { readAt: null, items: {}, agents: {} });

  watch(read.data, (answer) => {
    if (answer != null) held.value = answer;
  });

  usePolling(() => {
    if (document.visibilityState === "visible") void read.refresh();
  }, STANDING_MS);

  return { items: computed(() => held.value.items), agents: computed(() => held.value.agents), readAt: computed(() => held.value.readAt) };
}
