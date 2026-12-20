import type { ItemPlaceState, ItemWait, WaitedItem, WaitPart } from "./types";
import type { Translate } from "./wording";

// The console's fixed words for the agency's reason codes, read the same way by every screen that shows one. A
// code standing here is said in those words; one not here is left unsaid, so a reason the agency adds later never
// reaches a Korean screen as an English sentence.

const CODED: Readonly<Record<string, string>> = {
  "supervisor-answer": "todo.label.standing_answer",
  "launch-refused": "todo.label.standing_refused",
  "machine-room-held": "todo.label.standing_machine_room",
  "checkout-held": "todo.label.standing_checkout_wait",
  "start-kept": "todo.label.standing_start_kept",
  "seat-wait": "todo.label.standing_wait",
  "server-concurrency": "todo.label.standing_server",
  "no-seat-of-place": "todo.label.standing_no_seat",
  paused: "todo.label.standing_paused",
  unlaunchable: "todo.label.standing_unlaunchable",
  role_unknown: "todo.label.standing_role",
  agent_refused: "todo.label.standing_agent_refused",
  no_checkout: "todo.label.standing_no_checkout",
  agents_busy: "todo.label.standing_agents_busy",
  agents_unusable: "todo.label.standing_agents_unusable",
  agents_resting: "todo.label.standing_agents_resting",
  agents_peak_resting: "todo.label.standing_agents_peak_resting",
  "take-failed": "todo.label.standing_take_failed",
  could_start: "todo.label.standing_could_start"
};

// The reasons an item waits under, kept on the item itself at the moment the event that put it in the queue
// happened (the job service's `docs/api.md`, "Its waiting reason"; the agency's `docs/api.md`, 「item states」):
// one code standing here is said on the row, one not here is left unsaid.
const WAITED: Readonly<Record<string, string>> = {
  raised: "todo.label.reason_raised",
  approved: "todo.label.reason_approved",
  "job-stopped": "todo.label.reason_job_stopped",
  "hold-released": "todo.label.reason_hold_released",
  "lease-released": "todo.label.reason_lease_released",
  "lease-expired": "todo.label.reason_lease_expired",
  queued: "todo.label.reason_queued"
};

/** One of the item's own waiting reasons in the console's own words, read off the code the agency answers beside
 * `waiting`; nothing for a code this console has no words for yet, so a reason the agency adds later never reaches
 * a Korean screen as an English sentence. */
export function waitReasonWords(t: Translate, code: string | null | undefined): string | null {
  if (code === null || code === undefined) return null;

  const key = WAITED[code];

  return key === undefined ? null : t(key);
}

/** One of the agency's reason codes in the console's own words, read off what holds a room's or an agent's round
 * back; nothing for a code this console has no words for yet. */
export function reasonWords(t: Translate, code: string): string | null {
  const key = CODED[code];

  return key === undefined ? null : t(key);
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
