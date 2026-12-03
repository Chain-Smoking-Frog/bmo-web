import type { ItemPlaceState, ItemWait, QueueReason, WaitedItem, WaitPart } from "./types";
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

// Where an item stands, in the console's one state word, from the code the agency answers its place by (its
// `docs/api.md`, 「item states」). The codes that say a job of the item is doing its work, at its close or on the
// live system, all wear the word the console wears for a running row, and the two a seat or a road holds back wear
// the word it wears for a waiting one: an item another item's wait names is said in the same words as the row of it
// beside this one, never in a second vocabulary. `unread` is having read nothing, which is said by the reference
// that carries it, not by a state.
const PLACE_STATE: Readonly<Partial<Record<ItemPlaceState, string>>> = {
  dropped: "todo.label.state_dropped",
  merged: "todo.label.state_merged",
  reporting: "todo.label.state_reporting",
  done: "todo.label.state_done",
  stopping: "todo.label.state_held",
  held: "todo.label.state_held",
  "awaiting-approval": "todo.label.state_pending",
  closing: "todo.label.state_running",
  "awaiting-deploy": "todo.label.state_deploy",
  deploying: "todo.label.state_deploying",
  "waiting-seat": "todo.label.state_waiting",
  "waiting-model": "todo.label.state_waiting",
  starting: "todo.label.state_starting",
  reviewing: "todo.label.state_running",
  "checking-live": "todo.label.state_running",
  working: "todo.label.state_running",
  waiting: "todo.label.state_waiting"
};

/** Where an item stands, in the console's state word; nothing where the code is one this console has no word for
 * yet, or the agency read nothing that decides a place. */
export function placeStateWord(t: Translate, state: ItemPlaceState): string | null {
  const key = PLACE_STATE[state];

  return key === undefined ? null : t(key);
}

/** The items a wait's parts name, in the order they are written: what the console reads its named items against, so
 * the label's own words are split by the agency and nowhere else (its `docs/api.md`, 「item states」). */
export function waitedItems(wait: ItemWait | null | undefined): number[] {
  return [...new Set((wait?.parts ?? []).map((part) => part.item).filter((item): item is number => item !== null))];
}

// One line of a wait: what the part names, what is waited of it, and whether it has come. `said` stands alone and
// pressed for an item, which is the only thing on the line a person can open; `form` carries the pack's own order
// of the rest, so each language puts its words where that language says them.
export interface WaitingLine {
  said: string;
  form: string;
  come: string | null;
  // The item this line names, where it names one; pressed, that item opens.
  item: number | null;
  // The whole line, for a tooltip or a search.
  text: string;
}

/** What one item waits for, in the console's own words (docs/web.md, the TODO panel's section): one line per part
 * the agency read off the `waiting-for` label, in the order the label wrote them, and once beside them the reason
 * whoever set the item waiting left. `named` holds what the console could read of the items those parts name; an
 * item it never reached is said as that, and never as an item that is gone. `moment` writes an epoch-milliseconds
 * value in the reader's own form. Nothing where the item waits on nothing, and no line where the agency answers no
 * parts at all, which is an agency older than the list and leaves the reason to stand alone. */
export function waitingWords(
  t: Translate,
  wait: ItemWait | null | undefined,
  named: readonly WaitedItem[],
  moment: (at: number) => string
): { lines: WaitingLine[]; note: string | null } | null {
  if (wait === null || wait === undefined) return null;

  const note = wait.reason;

  if (wait.parts === undefined) return { lines: [], note };

  const parts = wait.parts;

  if (parts.length === 0) {
    return {
      lines: [line("", wait.named === null ? t("todo.label.wait_none") : t("todo.label.wait_no_part", { said: wait.named }), null, null)],
      note
    };
  }

  const known = new Map(named.map((one) => [one.item, one]));
  // Every part come and the item still standing waiting: the wait is met and the queue has yet to take it up, which
  // the whole of it says once, so no part of a met wait says it again on its own line.
  const met = parts.every((part) => part.come === true);
  const lines = parts.map((part) => partLine(t, part, known, moment, met));

  if (met) lines.push(line("", t("todo.label.wait_all_come"), null, null));

  return { lines, note };
}

/** What the badge's tooltip holds beyond the short words the badge itself wears: the parts of the condition and the
 * note left beside them, where the item carries a wait, and since when this reason has held, where the standing
 * knows the moment. Nothing else: the standing answer holds a code, who told it and a moment, and the agency's own
 * sentence of why is never shown, so a reason the reading gives no more than that has only its moment to add. */
export function standingTip(
  t: Translate,
  reason: QueueReason,
  wait: ItemWait | null | undefined,
  named: readonly WaitedItem[],
  moment: (at: number) => string
): string[] {
  const words = waitingWords(t, wait, named, moment);
  const lines = (words?.lines ?? []).map((one) => one.text);

  if (words !== null && words !== undefined && words.note !== null) lines.push(`${t("todo.label.wait_note")}: ${words.note}`);
  if (reason.since > 0) lines.push(t("todo.label.standing_since", { since: moment(reason.since) }));

  return lines;
}

function partLine(t: Translate, part: WaitPart, known: Map<number, WaitedItem>, moment: (at: number) => string, met: boolean): WaitingLine {
  // A part of a met wait is said by the line under them all; a part the grammar does not know names no thing that
  // could have come, so its having come is never asked of it; and a part whose reading failed is said as that.
  const come = met || part.kind === "unknown" ? null : part.come === true ? t("todo.label.wait_come") : part.come === null ? t("todo.label.wait_come_unknown") : null;

  if (part.item !== null) {
    const form = t(part.kind === "item-deploy" ? "todo.label.wait_form_deploy" : "todo.label.wait_form_end");

    return line(reference(t, part.item, known.get(part.item)), form, come, part.item);
  }

  if (part.kind === "seat") return line("", t("todo.label.wait_form_seat", { seat: part.seat ?? part.raw }), come, null);
  if (part.kind === "moment") return line("", t("todo.label.wait_form_moment", { at: part.at === null ? part.raw : moment(part.at) }), come, null);

  return line("", t("todo.label.wait_form_unknown", { said: part.raw }), null, null);
}

// The item a part names, with the title the job service answers for it and where it stands: none where the service
// holds no such item, and none read where this read could not reach it, which are two different sayings.
function reference(t: Translate, item: number, read: WaitedItem | undefined): string {
  if (read === undefined) return t("todo.label.wait_ref_unread", { id: item });
  if (read.title === null) return t("todo.label.wait_ref_gone", { id: item });

  const state = placeStateWord(t, read.state);

  return state === null ? t("todo.label.wait_ref_title", { id: item, title: read.title }) : t("todo.label.wait_ref_state", { id: item, title: read.title, state });
}

function line(said: string, form: string, come: string | null, item: number | null): WaitingLine {
  const text = [said, form, come].filter((piece): piece is string => piece !== "" && piece !== null).join(" ");

  return { said, form, come, item, text };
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
