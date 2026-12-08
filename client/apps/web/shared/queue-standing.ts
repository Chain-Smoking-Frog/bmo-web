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
  return reason === undefined || reason === null ? null : reasonWords(t, reason.code);
}

// The reasons an item waits under, kept on the item itself where the queue's standing names none of it (the
// agency's `docs/api.md`, 「item states」): one code standing here is said on the row, one not here is left
// unsaid, as the standing's own codes are.
const WAITED: Readonly<Record<string, string>> = {
  "close-wait": "todo.label.reason_close_wait",
  "job-stopped": "todo.label.reason_job_stopped",
  "hold-released": "todo.label.reason_hold_released"
};

/** One of the item's own waiting reasons in the console's own words, read off the code the agency answers beside
 * `waiting`; nothing for a code this console has no words for yet, so a reason the agency adds later never reaches
 * a Korean screen as an English sentence. */
export function waitReasonWords(t: Translate, code: string | null | undefined): string | null {
  if (code === null || code === undefined) return null;

  const key = WAITED[code];

  return key === undefined ? null : t(key);
}

/** One of the agency's reason codes in the console's own words, wherever the agency names it — the queue's standing
 * or what a room's turn waits for; nothing for a code this console has no words for yet. */
export function reasonWords(t: Translate, code: string): string | null {
  const coded = CODED[code];

  return coded === undefined ? null : t(coded.key);
}

/** Whether a reason stops a launch from being carried out at all, rather than waiting for a thing to come. */
export function standingBlocks(reason: QueueReason | null | undefined): boolean {
  return reason === null || reason === undefined ? false : (CODED[reason.code]?.blocks ?? false);
}

// What a place is called is asked of the caller (`placeWord`): the console wears one word for each place the agency
// answers, from its one table (docs/web.md, the TODO panel's section), and the item another item's wait names is
// said in that same word as its own row beside it, never in a second vocabulary.

/** The items a wait's parts name, in the order they are written: what the console reads its named items against, so
 * the label's own words are split by the agency and nowhere else (its `docs/api.md`, 「item states」). */
export function waitedItems(wait: ItemWait | null | undefined): number[] {
  return [...new Set((wait?.parts ?? []).map(partItem).filter((item): item is number => item !== null))];
}

// The item a part names: a whole number under `item`, and none where the key holds anything else or is missing,
// which is how the agency answers every part whose form names no item.
function partItem(part: WaitPart): number | null {
  return Number.isInteger(part.item) ? (part.item as number) : null;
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
  moment: (at: number) => string,
  placeWord: (state: ItemPlaceState) => string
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
  const lines = parts.map((part) => partLine(t, part, known, moment, met, placeWord));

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
  moment: (at: number) => string,
  placeWord: (state: ItemPlaceState) => string
): string[] {
  const words = waitingWords(t, wait, named, moment, placeWord);
  const lines = (words?.lines ?? []).map((one) => one.text);

  if (words !== null && words !== undefined && words.note !== null) lines.push(`${t("todo.label.wait_note")}: ${words.note}`);
  if (reason.since > 0) lines.push(t("todo.label.standing_since", { since: moment(reason.since) }));

  return lines;
}

function partLine(t: Translate, part: WaitPart, known: Map<number, WaitedItem>, moment: (at: number) => string, met: boolean, placeWord: (state: ItemPlaceState) => string): WaitingLine {
  // A part of a met wait is said by the line under them all; a part the grammar does not know names no thing that
  // could have come, so its having come is never asked of it; and a part whose reading failed is said as that.
  const come = met || part.kind === "unknown" ? null : part.come === true ? t("todo.label.wait_come") : part.come === null ? t("todo.label.wait_come_unknown") : null;

  const item = partItem(part);

  if (item !== null) {
    const form = t(part.kind === "item-deploy" ? "todo.label.wait_form_deploy" : "todo.label.wait_form_end");

    return line(reference(t, item, known.get(item), placeWord), form, come, item);
  }

  if (part.kind === "seat") return line("", t("todo.label.wait_form_seat", { seat: part.seat ?? part.raw }), come, null);
  if (part.kind === "moment") return line("", t("todo.label.wait_form_moment", { at: typeof part.at === "number" ? moment(part.at) : part.raw }), come, null);

  return line("", t("todo.label.wait_form_unknown", { said: part.raw }), null, null);
}

// The item a part names, with the title the job service answers for it and where it stands: none where the service
// holds no such item, and none read where this read could not reach it, which are two different sayings.
function reference(t: Translate, item: number, read: WaitedItem | undefined, placeWord: (state: ItemPlaceState) => string): string {
  if (read === undefined) return t("todo.label.wait_ref_unread", { id: item });
  if (read.title === null) return t("todo.label.wait_ref_gone", { id: item });

  return t("todo.label.wait_ref_state", { id: item, title: read.title, state: placeWord(read.state) });
}

function line(said: string, form: string, come: string | null, item: number | null): WaitingLine {
  const text = [said, form, come].filter((piece): piece is string => piece !== "" && piece !== null).join(" ");

  return { said, form, come, item, text };
}
