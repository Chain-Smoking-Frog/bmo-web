import { countText } from "./numbers";

import type { DeployHold, WorkQueuePlace } from "#shared/types";
import type { Translate } from "#shared/wording";

// What an item's place in the queue and its holds stand on, in the words the console's card in the queue says them.

const TURN_WORDS: Record<WorkQueuePlace["turn"], string> = {
  resume: "todo.label.queue_turn_resume",
  passed: "todo.label.queue_turn_passed",
  held: "todo.label.queue_turn_held"
};

/** The word naming a stopped order's turn alone, as the console's card in the queue says it. */
export function queueTurnWord(t: Translate, place: WorkQueuePlace): string {
  return t(TURN_WORDS[place.turn]);
}

const HELD_WORDS = {
  stop: "todo.label.held_stop",
  stopping: "todo.label.held_stopping",
  pause: "todo.label.held_pause",
  pausing: "todo.label.held_pausing",
  failure: "todo.label.held_failure",
  plain: "todo.label.held_plain",
  pending: "todo.label.held_pending"
} as const;

/** The word a held item wears, by who set it aside and whether its run still ends; the kinds never share a word. */
export function heldLabel(t: Translate, kind: "stop" | "pause" | "failure" | null, pending: boolean): string {
  if (kind === "stop") return t(pending ? HELD_WORDS.stopping : HELD_WORDS.stop);
  if (kind === "pause") return t(pending ? HELD_WORDS.pausing : HELD_WORDS.pause);
  if (pending) return t(HELD_WORDS.pending);

  return t(kind === "failure" ? HELD_WORDS.failure : HELD_WORDS.plain);
}

// What the deployment's hold on the queue waits on, in the words a reader takes it by: the items whose jobs
// must end before the batch goes up — "goes up when #1389 ends" — or how many jobs where their items could
// not be read. The time it gives up at is not a time the deployment ends, so it is not said here.
export function holdWaits(t: Translate, hold: DeployHold): string {
  if (hold.waitingFor !== null && hold.waitingFor.length > 0) {
    return t("todo.status.deploy_hold_after", { items: hold.waitingFor.map((item) => `#${item}`).join(", ") });
  }

  if (hold.waitingOn === null) {
    return t("todo.status.deploy_hold_jobs_unread");
  }

  return hold.waitingOn.length === 0 ? t("todo.status.deploy_hold_no_jobs") : t("todo.status.deploy_hold_jobs", { n: countText(hold.waitingOn.length) });
}
