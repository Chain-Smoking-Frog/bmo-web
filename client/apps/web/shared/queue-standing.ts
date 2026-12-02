import type { QueueReason } from "./types";
import type { Translate } from "./wording";

// The console's fixed words for the agency's queue standing (its `docs/api.md`, 「queue」), read the same way by
// the row that shows a reason and by the board's search that a word on the screen must reach. Kept here, in the
// shared half, so the server narrowing the board and the screen drawing the row say one thing in one language.
// A code standing here is said on the row; one not here is left unsaid, so a reason the agency adds later never
// reaches a Korean screen as an English sentence.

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
  agents_resting: { key: "todo.label.standing_agents_resting", blocks: true },
  "take-failed": { key: "todo.label.standing_take_failed", blocks: true },
  could_start: { key: "todo.label.standing_could_start", blocks: false }
};

/** Why one item does not start, in the console's own words; nothing where the agency has no reason for it, or one
 * this console has no words for yet. */
export function standingLine(t: Translate, reason: QueueReason | undefined | null): string | null {
  const coded = reason === undefined || reason === null ? undefined : CODED[reason.code];

  return coded === undefined ? null : t(coded.key);
}

/** Whether a reason stops a launch from being carried out at all, rather than waiting for a thing to come. */
export function standingBlocks(reason: QueueReason | null | undefined): boolean {
  return reason === null || reason === undefined ? false : (CODED[reason.code]?.blocks ?? false);
}

/** The place a seat takes work of its own from, in the console's own words (WORDING.md, 「Console text」):
 * the supervisors' queue, one project by its number, or none, which leaves it the runs that name it alone.
 * The seat's row and its settings field say it the same way. */
export function placeWords(t: Translate, place: string | null): string {
  if (place === null) return t("agents.label.place_none");
  if (place === "todo") return t("agents.label.place_global");
  const id = /^project-(\d+)$/.exec(place)?.[1];

  return id === undefined ? place : t("agents.label.place_project", { id });
}
