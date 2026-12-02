import { usePolling } from "./polling";

import type { QueueReason, QueueStandingView } from "#shared/types";
import type { Ref } from "vue";

// How often the queue's standing is read again while a board showing it stands and the browser tab is seen. It is
// the agency's own look at its queue, read again on its clock, not one kept between them.
const STANDING_MS = 10_000;

// Each code of the agency's queue standing (its `docs/api.md`, 「queue」) with the console's own words for it and
// whether it waits on something not yet come or stops a launch from being carried out at all. A code standing here
// is said on the row; one not here is left unsaid, so a reason the agency adds later never reaches a Korean screen
// as an English sentence.
interface StandingCode {
  key: string;
  // Whether the reason keeps a launch from happening rather than waiting for a thing to come.
  blocks: boolean;
}

const CODED: Readonly<Record<string, StandingCode>> = {
  "supervisor-answer": { key: "todo.label.standing_answer", blocks: false },
  "launch-refused": { key: "todo.label.standing_refused", blocks: true },
  "machine-room-held": { key: "todo.label.standing_machine_room", blocks: false },
  "checkout-held": { key: "todo.label.standing_checkout_wait", blocks: false },
  "start-kept": { key: "todo.label.standing_start_kept", blocks: false },
  "seat-wait": { key: "todo.label.standing_wait", blocks: false },
  "server-concurrency": { key: "todo.label.standing_server", blocks: false },
  "no-seat-of-place": { key: "todo.label.standing_no_seat", blocks: true },
  paused: { key: "todo.label.standing_paused", blocks: true },
  unlaunchable: { key: "todo.label.standing_unlaunchable", blocks: true },
  no_host: { key: "todo.label.standing_no_host", blocks: true },
  role_unknown: { key: "todo.label.standing_role", blocks: true },
  agent_refused: { key: "todo.label.standing_agent_refused", blocks: true },
  no_checkout: { key: "todo.label.standing_no_checkout", blocks: true },
  agents_busy: { key: "todo.label.standing_agents_busy", blocks: false },
  agents_unusable: { key: "todo.label.standing_agents_unusable", blocks: true },
  could_start: { key: "todo.label.standing_could_start", blocks: false }
};

/** The queue's standing, read under one key by every part that shows it and read again on its own clock. A seat's
 * reason is read by its key, an item's by its number; where the agency has nothing to say the maps stand empty. */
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

/** Why one item does not start, in the console's own words; nothing where the agency has no reason for it, or one
 * this console has no words for yet. */
export function standingLine(t: (key: string) => string, reason: QueueReason | undefined): string | null {
  const coded = reason === undefined ? undefined : CODED[reason.code];

  return coded === undefined ? null : t(coded.key);
}

/** Whether a reason stops a launch from being carried out at all, rather than waiting for a thing to come. */
export function standingBlocks(reason: QueueReason | null | undefined): boolean {
  return reason === null || reason === undefined ? false : (CODED[reason.code]?.blocks ?? false);
}
