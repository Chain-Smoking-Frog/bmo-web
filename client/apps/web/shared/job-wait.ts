import type { JobWait, JobWaitItem } from "./types";
import type { Translate } from "./wording";

// What a job under way waits for, in the console's words, read the one way by the row of the queue, the item's own
// page and an agent's row (docs/web.md, the TODO panel's section and 「What each agent is doing now」). The agency
// answers a wait as a kind and its facts, never as a sentence to be parsed; this is where those words are made from
// the kind. How long it has stood is added by the screen, which holds the clock its line moves on.

// The word each kind of wait is read by. A kind the console has no word for is said by the name it arrived with,
// under the frame for a wait it cannot name.
const WAIT_HEADS: Record<JobWait["for"], string> = {
  "background-work": "todo.label.job_wait_background",
  command: "todo.label.job_wait_command",
  answer: "todo.label.job_wait_answer",
  seat: "todo.label.job_wait_seat",
  road: "todo.label.job_wait_road",
  card: "todo.label.job_wait_card",
  supply: "todo.label.job_wait_supply",
  "work-order": "todo.label.job_wait_work_order",
  checkout: "todo.label.job_wait_checkout"
};

/** What a wait says in one line's worth of short words: the kind's own word, the one thing the kind names beside it
 * (the agent whose seat, the repository whose checkout, the card service, the program's own words for the work it left
 * running), and how many things it stands on where the kind names more than it can show. `since` is the moment the
 * wait began, in epoch milliseconds, null where the answer holds no moment for the kind. */
export interface JobWaitWords {
  head: string;
  subject: string | null;
  parts: number;
  since: number | null;
}

/** Whether an answer says the job waits on anything at all. An agency older than this telling, or a reading that never
 * reached one, answers no wait — which is the usual case and the one a row says its standing word for. */
export function jobWaits(waiting: JobWait | null | undefined): waiting is JobWait {
  return waiting !== null && waiting !== undefined;
}

// The first thing a wait stands on, whose own words name what is running.
function firstOf(waits: readonly JobWaitItem[]): JobWaitItem | null {
  return waits.length === 0 ? null : waits[0]!;
}

export function jobWaitWords(t: Translate, waiting: JobWait | null | undefined): JobWaitWords | null {
  if (!jobWaits(waiting)) return null;

  const known: Partial<Record<JobWait["for"], string>> = WAIT_HEADS;
  const key = known[waiting.for];
  const named = key === undefined ? t("todo.label.job_wait_unknown", { kind: waiting.for }) : t(key);
  const first = firstOf(waiting.waits);

  return {
    // An answer owed is the one wait whose own telling matters beyond the kind: whether the job gave its checkout up
    // while it waits changes what the reader can do about it, and the console says that by a word of its own.
    head: waiting.for === "answer" && waiting.parked === true ? t("todo.label.job_wait_answer_parked") : named,
    subject:
      waiting.for === "seat" ? waiting.seat
      : waiting.for === "checkout" ? waiting.checkout
      : waiting.for === "card" ? waiting.service
      : waiting.for === "background-work" || waiting.for === "command" ? (first?.description ?? first?.command ?? null)
      : null,
    parts: waiting.waits.length,
    since: waiting.since
  };
}

/** The wait in one short line, as a screen with room for a line alone says it beside what else it shows (an agent's
 * row, a room's list of what is under way): the kind's word and the one thing it names, null where it waits on
 * nothing. */
export function jobWaitSaying(t: Translate, waiting: JobWait | null | undefined): string | null {
  const wait = jobWaitWords(t, waiting);

  return wait === null ? null : [wait.head, wait.subject].filter((part): part is string => part !== null).join(" · ");
}

// What each kind of thing a wait stands on is called. A kind the console has no word for is said by the name the
// agency wrote it with, which is machine text rather than anybody's UI words.
const WAIT_KIND_WORDS: Record<string, string> = {
  subagent: "todo.label.job_wait_kind_subagent",
  workflow: "todo.label.job_wait_kind_workflow",
  shell: "todo.label.job_wait_kind_shell",
  command: "todo.label.job_wait_kind_shell"
};

/** The whole of a wait, thing by thing, for the screen that has room for it: what each one is — the words the program
 * launched it with, or its command line where it was launched with none — beside how far its runner says it has come,
 * when its log last grew, and how long it has stood. `elapsed` and `ago` say a span of time in the reader's own words,
 * which is the screen's clock to supply; an `ago` of null leaves that saying out. */
export interface JobWaitPart {
  key: string;
  what: string;
  detail: string;
}

export function jobWaitParts(
  t: Translate,
  waiting: JobWait | null | undefined,
  times: { elapsed: (since: number) => string; ago: (at: number) => string | null }
): JobWaitPart[] {
  if (!jobWaits(waiting)) return [];

  return waiting.waits.map((one, at): JobWaitPart => {
    const wrote = one.lastWroteAt === null ? null : times.ago(one.lastWroteAt);
    const detail = [
      one.passed !== null && one.failed !== null ? t("todo.label.job_wait_progress", { passed: one.passed, failed: one.failed }) : null,
      wrote === null ? null : t("todo.label.job_wait_wrote", { time: wrote }),
      times.elapsed(one.since)
    ].filter((part): part is string => part !== null && part !== "");

    const named: Partial<Record<string, string>> = WAIT_KIND_WORDS;
    const word = named[one.kind];

    return {
      key: one.id ?? `${waiting.for}-${at}`,
      what: one.description ?? one.command ?? (word === undefined ? one.kind : t(word)),
      detail: detail.join(" · ")
    };
  });
}
