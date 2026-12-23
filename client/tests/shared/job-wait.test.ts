import { describe, expect, test } from "bun:test";

import { jobWaitParts, jobWaitWords, jobWaits } from "../../apps/web/shared/job-wait";
import { wording } from "../../apps/web/shared/wording";

import type { JobWait, JobWaitItem, JobWaitKind } from "../../apps/web/shared/types";

// What a job under way waits for, in the console's words (docs/web.md, the TODO panel's section and 「What each agent is
// doing now」). The agency answers a wait as a kind and its facts, never as a sentence to be parsed (its `docs/api.md`,
// 「assignments and jobs」), and this one reading is where every screen's words for it are made, so the row of the queue,
// the item's own page and an agent's cell cannot say one wait three ways.

const t = wording;

const NO_FACTS = {
  since: null,
  resting: null,
  seat: null,
  checkout: null,
  service: null,
  question: null,
  parked: null,
  check: null,
  orderer: null,
  owes: null,
  reason: null,
  said: null,
  waits: []
};

const wait = (over: Partial<JobWait> = {}): JobWait => ({ for: "background-work", ...NO_FACTS, ...over });

const thing = (over: Partial<JobWaitItem> = {}): JobWaitItem => ({
  id: "run-a",
  kind: "shell",
  description: "photo test of the album screen",
  command: "bun run shot",
  since: 1_700_000_000_000,
  lastWroteAt: null,
  passed: null,
  failed: null,
  ...over
});

// How a screen's clock says a span, stood in so that what is judged here are the words and not the real time.
const CLOCK = { elapsed: (since: number) => `stood-${since}`, ago: (at: number) => `wrote-${at}`, moment: (at: number) => `at-${at}` };
const BEGAN = wording("todo.label.job_wait_since", { time: "at-1700000000000" });

describe("what a job under way waits for, in one line's words", () => {
  test("says nothing at all where the job waits on nothing, or where the answer named none", () => {
    expect(jobWaitWords(t, null)).toBeNull();
    // An agency older than this telling answers no wait at all, which is the same case for a screen.
    expect(jobWaitWords(t, undefined)).toBeNull();
    expect(jobWaitParts(t, undefined, CLOCK)).toEqual([]);
    expect(jobWaits(null)).toBe(false);
    expect(jobWaits(undefined)).toBe(false);
    expect(jobWaits(wait())).toBe(true);
  });

  // The word each kind is read by, named here as the pack holds it: a kind that loses its word, or one another kind
  // is read by as well, is a row that says the wrong thing about what its job waits on.
  const HEADS: Record<JobWaitKind, string> = {
    "background-work": "todo.label.job_wait_background",
    command: "todo.label.job_wait_command",
    answer: "todo.label.job_wait_answer",
    seat: "todo.label.job_wait_seat",
    road: "todo.label.job_wait_road",
    card: "todo.label.job_wait_card",
    supply: "todo.label.job_wait_supply",
    checkout: "todo.label.job_wait_checkout",
    room: "todo.label.job_wait_room",
    review: "todo.label.job_wait_review"
  };

  test("words each kind the agency answers by the pack's own word for it, no two kinds sharing one word", () => {
    const kinds = Object.keys(HEADS) as JobWaitKind[];

    expect(kinds.length).toBe(10);

    for (const kind of kinds) {
      expect(jobWaitWords(t, wait({ for: kind }))?.head).toBe(wording(HEADS[kind]));
    }

    const heads = kinds.map((kind) => wording(HEADS[kind]));

    expect(new Set(heads).size).toBe(kinds.length);
  });

  test("names the one thing its kind carries, and nothing beside the kind where it names none", () => {
    expect(jobWaitWords(t, wait({ for: "seat", seat: "agent-a" }))?.subject).toBe("agent-a");
    expect(jobWaitWords(t, wait({ for: "checkout", checkout: "repo-a" }))?.subject).toBe("repo-a");
    expect(jobWaitWords(t, wait({ for: "card", service: "card-a" }))?.subject).toBe("card-a");
    expect(jobWaitWords(t, wait({ for: "review", orderer: "supervisor-a", check: "promises" }))?.subject).toBe("supervisor-a");
    // The work the job left running is named by the words its program launched it with, its command line where it was
    // launched with none.
    expect(jobWaitWords(t, wait({ waits: [thing()] }))?.subject).toBe("photo test of the album screen");
    expect(jobWaitWords(t, wait({ for: "command", waits: [thing({ description: null })] }))?.subject).toBe("bun run shot");
    // A seat, a road or a supply names no thing the row could show beside its kind, even where the answer carries one.
    expect(jobWaitWords(t, wait({ for: "seat" }))?.subject).toBeNull();
    expect(jobWaitWords(t, wait({ for: "road" }))?.subject).toBeNull();
    expect(jobWaitWords(t, wait({ for: "supply", waits: [thing()] }))?.subject).toBeNull();
  });

  test("says a seat is waited to free only where the seats are taken or no reason is told", () => {
    const head = (reason: string | null | undefined) => jobWaitWords(t, wait({ for: "seat", reason: reason as string | null }))?.head;
    const heads: [string, string][] = [
      ["supervisor-answer", "todo.label.job_wait_seat_answer"],
      ["seat-wait", "todo.label.job_wait_seat_condition"],
      ["agents_asking", "todo.label.job_wait_seat_asking"],
      ["could_start", "todo.label.job_wait_seat_assign"],
      ["launch-refused", "todo.label.standing_refused"],
      ["take-failed", "todo.label.standing_take_failed"],
      ["no-seat-of-place", "todo.label.standing_no_seat"],
      ["server-concurrency", "todo.label.standing_server"],
      ["agents_peak_resting", "todo.label.standing_agents_peak_resting"],
      ["agents_resting", "todo.label.standing_agents_resting"],
      ["agents_unusable", "todo.label.standing_agents_unusable"],
      ["a-code-with-no-word-yet", "todo.label.job_wait_seat_assign"]
    ];

    for (const [reason, key] of heads) expect(head(reason)).toBe(wording(key));
    for (const reason of ["agents_busy", null, undefined]) expect(head(reason)).toBe(wording("todo.label.job_wait_seat"));
    expect(heads.map(([reason]) => head(reason))).not.toContain(wording("todo.label.job_wait_seat"));
  });

  test("says an answer the job gave its checkout up for by a word of its own", () => {
    expect(jobWaitWords(t, wait({ for: "answer", parked: true }))?.head).toBe(wording("todo.label.job_wait_answer_parked"));
    expect(jobWaitWords(t, wait({ for: "answer", parked: false }))?.head).toBe(wording("todo.label.job_wait_answer"));
    expect(jobWaitWords(t, wait({ for: "answer" }))?.head).toBe(wording("todo.label.job_wait_answer"));
  });

  test("says a report before its supervisor by its own word, and the send a review owes where no check stands", () => {
    const standing = wait({ for: "review", since: 1_700_000_000_000, orderer: "supervisor-a", check: "promises" });

    expect(jobWaitWords(t, standing)).toEqual({
      head: wording("todo.label.job_wait_review"),
      subject: "supervisor-a",
      parts: 0,
      since: 1_700_000_000_000
    });
    expect(jobWaitWords(t, { ...standing, parked: true })?.head).toBe(wording("todo.label.job_wait_review_parked"));
    expect(jobWaitWords(t, { ...standing, check: null, owes: "close" })?.head).toBe(wording("todo.label.job_wait_review_close"));
    expect(jobWaitWords(t, { ...standing, check: null, owes: "live" })?.head).toBe(wording("todo.label.job_wait_review_live"));
    // A review that names neither a check nor a send it owes is still a review waiting, said by the plain word.
    expect(jobWaitWords(t, wait({ for: "review" }))?.head).toBe(wording("todo.label.job_wait_review"));
  });

  test("a kind the console has no word for is said by the name it arrived with, under the frame for an unknown wait", () => {
    const words = jobWaitWords(t, wait({ for: "moon-battery" as JobWaitKind, seat: "agent-a" }));

    expect(words?.head).toBe(wording("todo.label.job_wait_unknown", { kind: "moon-battery" }));
    // A kind the console has not met is still a wait it says something about: the frame carries its name.
    expect(words?.parts).toBe(0);
  });

  test("counts the things it stands on and carries from when the wait began", () => {
    expect(
      jobWaitWords(
        t,
        wait({
          since: 1_700_000_000_000,
          waits: [thing(), thing({ id: "run-b", description: "the whole suite", command: "bun test" })]
        })
      )
    ).toEqual({
      head: wording("todo.label.job_wait_background"),
      subject: "photo test of the album screen",
      parts: 2,
      since: 1_700_000_000_000
    });
  });
});

describe("every thing a wait stands on, for the screen with room for it", () => {
  test("says each one beside how far its runner says it has come, when its log last grew and how long it has stood", () => {
    const parts = jobWaitParts(
      t,
      wait({
        waits: [
          thing({ passed: 7, failed: 1, lastWroteAt: 1_700_000_600_000 }),
          thing({ id: "run-b", kind: "subagent", description: "read the release notes", command: null, passed: null, failed: null })
        ]
      }),
      CLOCK
    );

    expect(parts).toEqual([
      {
        key: "run-a",
        what: "photo test of the album screen",
        detail: [
          wording("todo.label.job_wait_progress", { passed: 7, failed: 1 }),
          wording("todo.label.job_wait_wrote", { time: "wrote-1700000600000" }),
          BEGAN,
          "stood-1700000000000"
        ].join(" · ")
      },
      { key: "run-b", what: "read the release notes", detail: `${BEGAN} · stood-1700000000000` }
    ]);
  });

  test("leaves the last saying out where the thing has written nothing yet, or where the screen has no word for how long ago", () => {
    const silent = jobWaitParts(t, wait({ waits: [thing()] }), CLOCK);

    expect(silent[0]!.detail).toBe(`${BEGAN} · stood-1700000000000`);
    expect(jobWaitParts(t, wait({ waits: [thing({ lastWroteAt: 1_700_000_600_000 })] }), { ...CLOCK, ago: () => null })[0]!.detail).toBe(
      `${BEGAN} · stood-1700000000000`
    );
    // A run that reports no figures says none: no count of passes and failures stands where nothing was counted.
    expect(jobWaitParts(t, wait({ waits: [thing({ failed: null })] }), CLOCK)[0]!.detail).toBe(`${BEGAN} · stood-1700000000000`);
  });

  test("calls a thing by the words it was launched with, its command where it has none, and its kind where it has neither", () => {
    const named = (over: Partial<JobWaitItem>) => jobWaitParts(t, wait({ waits: [thing(over)] }), CLOCK)[0]!.what;

    expect(named({})).toBe("photo test of the album screen");
    expect(named({ description: null })).toBe("bun run shot");
    expect(named({ description: null, command: null })).toBe(wording("todo.label.job_wait_kind_shell"));
    expect(named({ description: null, command: null, kind: "workflow" })).toBe(wording("todo.label.job_wait_kind_workflow"));
    expect(named({ description: null, command: null, kind: "subagent" })).toBe(wording("todo.label.job_wait_kind_subagent"));
    // A kind the console has no word for keeps the machine's name it arrived with, which is its own rather than a key.
    expect(named({ description: null, command: null, kind: "moon-battery" })).toBe("moon-battery");
  });

  test("names each part by its own id, and by the wait beside its place where the answer carries none", () => {
    const keys = jobWaitParts(
      t,
      wait({ for: "seat", waits: [thing({ id: null }), thing({ id: null, kind: "subagent" })] }),
      CLOCK
    ).map((one) => one.key);

    expect(keys).toEqual(["seat-0", "seat-1"]);
  });
});
