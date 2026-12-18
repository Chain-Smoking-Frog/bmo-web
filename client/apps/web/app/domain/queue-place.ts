import type { WorkQueuePlace } from "#shared/types";
import type { Translate } from "#shared/wording";

// What an item's place in the queue and its holds stand on, in the words the console's card in the queue says them.

const PLACE_WORDS: Record<WorkQueuePlace["state"], string> = {
  resume: "todo.label.queue_place_resume",
  passed: "todo.label.queue_place_passed",
  held: "todo.label.queue_place_held"
};

/** The word naming a stopped order's place alone, as the console's card in the queue says it. */
export function queuePlaceWord(t: Translate, place: WorkQueuePlace): string {
  return t(PLACE_WORDS[place.state]);
}

const HELD_WORDS = {
  stop: "todo.label.held_stop",
  stopping: "todo.label.held_stopping",
  pause: "todo.label.held_pause",
  pausing: "todo.label.held_pausing",
  failure: "todo.label.held_failure",
  follow: "todo.label.held_follow",
  check: "todo.label.held_check",
  plain: "todo.label.held_plain",
  pending: "todo.label.held_pending"
} as const;

/** The word a held item wears, by who set it aside and whether its run still ends; the kinds never share a word. */
export function heldLabel(t: Translate, kind: "stop" | "pause" | "failure" | "follow" | "check" | null, pending: boolean): string {
  if (kind === "stop") return t(pending ? HELD_WORDS.stopping : HELD_WORDS.stop);
  if (kind === "pause") return t(pending ? HELD_WORDS.pausing : HELD_WORDS.pause);
  if (kind === "follow") return t(HELD_WORDS.follow);
  if (kind === "check") return t(HELD_WORDS.check);
  if (pending) return t(HELD_WORDS.pending);

  return t(kind === "failure" ? HELD_WORDS.failure : HELD_WORDS.plain);
}
