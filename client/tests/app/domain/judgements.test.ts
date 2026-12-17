import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { secondsText } from "../../../apps/web/app/domain/numbers";

import { homedJudgements, instructionParts, verdictWords, judgementText, keptOffer, lineAnswer, lineKept, narrowedOffer, openedCards, openedRounds, roadName, roadOutcome, roadOutcomeCode, sortCode, sortLabel, stageCode, stageLabel, verdictTone, wholeOf } from "../../../apps/web/app/domain/judgements";

import type { GateOfferRecord, Judgement, RoundOpening } from "../../../apps/web/shared/types";
import { WORKER } from "../../support/ids";
import KO from "../../fixtures/app/domain/judgements.test.ko.json";

describe("judgementText", () => {
  test("a list the two write differently is one text, not two", () => {
    // The classifier answers one slug to a line; the verdict keeps them on one line.
    expect(
      judgementText("room-founding, owner-habits, room-inside-jokes", "room-founding\nowner-habits\nroom-inside-jokes")
    ).toBe("room-founding\nowner-habits\nroom-inside-jokes");
    expect(judgementText("none", "none")).toBe("none");
  });

  test("a detail that says something else keeps both, the verdict first", () => {
    expect(judgementText(KO.line_20, KO.line_20_2)).toBe(KO.line_20_3);
  });

  test("a multi-line detail comes through with its lines intact", () => {
    expect(judgementText(KO.line_24, KO.line_24_2)).toBe(KO.line_24_3);
  });

  test("an empty detail changes nothing", () => {
    expect(judgementText("PASS", "")).toBe("PASS");
    expect(judgementText("PASS", null)).toBe("PASS");
    expect(judgementText("  PASS  ", "  PASS  ")).toBe("PASS");
  });

  test("the verdict's tone is read off its opening marker", () => {
    expect(verdictTone(KO.line_34)).toBe("error");
    expect(verdictTone(KO.line_35)).toBe("success");
    expect(verdictTone("PLAIN")).toBe("neutral");
  });

  test("only a marker standing whole counts, never a name that opens with one", () => {
    expect(verdictTone("PASS")).toBe("success");
    expect(verdictTone("FAIL")).toBe("error");
    expect(verdictTone(KO.line_42)).toBe("error");
    expect(verdictTone("failed-hold-release-by-bmo, job-failure-report")).toBe("neutral");
    expect(verdictTone("FAILED-HOLD-RELEASE-BY-AGENT")).toBe("neutral");
    expect(verdictTone("passage-notes")).toBe("neutral");
    // What went out or came out clean passed; a send that failed failed; a skip or a defuse did neither.
    expect(verdictTone("SENT")).toBe("success");
    expect(verdictTone("CLEAN")).toBe("success");
    expect(verdictTone("FAILED")).toBe("error");
    expect(verdictTone("SKIP: no candidates")).toBe("neutral");
    expect(verdictTone("DEFUSE")).toBe("neutral");
    expect(verdictTone(KO.line_46)).toBe("neutral");
  });
});


// Opening a message's judgements is one press, and the summary is the only thing that folds.
describe("what stands open when a row of judgements is opened", () => {
  function judgement(id: number, stage: string): Judgement {
    return { id, chatId: -1, messageId: "7", stage, verdict: "PASS", detail: null, createdAt: 100 };
  }

  const judgements = [judgement(1, "classifier"), judgement(2, "chat"), judgement(3, "content-judge")];

  test("every one of them, so one press says the whole of it", () => {
    expect(openedCards(judgements, true).map((one) => one.id)).toEqual([1, 2, 3]);
  });

  test("and closing the row puts them all away, so it goes back to the line it was", () => {
    expect(openedCards(judgements, false)).toEqual([]);
  });

  test("a message with no judgement opens to nothing either way", () => {
    expect(openedCards([], true)).toEqual([]);
  });

  test("a stage that arrives while the row is open stands open with the rest", () => {
    expect(openedCards([...judgements, judgement(4, "people-search")], true).map((one) => one.id)).toEqual([1, 2, 3, 4]);
  });
});

// What opened a round is said once above its cards, and a gate asked about none says what it narrowed.
describe("what opened a round", () => {
  const offer = (stage: string, asked: number, rules: string[] | null): GateOfferRecord =>
    ({ stage, held: 20, asked, kept: { item: 0, keyword: asked, word: 2, person: 0, recent: 1 }, capped: 0, rules });
  const opening: RoundOpening = {
    instructions: [{ id: 5, sort: "run_state", summary: "#12 · queue-waiting", createdAt: 1 }],
    offers: [offer("people-search", 0, ["item"]), offer("room-memories", 3, null), offer("library-knowledge", 0, null)],
  };
  const judgement = (id: number, stage: string, round: string | null, opened: RoundOpening | null = opening): Judgement =>
    ({ id, chatId: -1, messageId: "7", stage, verdict: KO.line_128, detail: null, createdAt: 100, round, ...(opened === null ? {} : { opening: opened }) });

  test("stands each round's cards together under the one opening, in the order they stand", () => {
    const rounds = openedRounds([judgement(1, "people-search", "r1"), judgement(2, "room-memories", "r1"), judgement(3, "chat", "r2", null), judgement(4, "chat", null)]);

    expect(rounds.map((round) => [round.key, round.judgements.map((one) => one.id), round.opening === opening])).toEqual([
      ["r1", [1, 2], true],
      ["r2", [3], false],
      ["judgement:4", [4], true],
    ]);
  });

  test("a gate asked about none says how many it narrowed from and whether it kept by the item rule alone", () => {
    expect(narrowedOffer(judgement(1, "people-search", "r1"))).toEqual({ held: 20, left: 0, itemRule: true });
    expect(narrowedOffer(judgement(2, "library-knowledge", "r1"))).toEqual({ held: 20, left: 0, itemRule: false });
  });

  test("a gate's card carries what each of its rules kept where its round's record holds a row for it, and none where not", () => {
    expect(keptOffer(judgement(2, "room-memories", "r1"))).toEqual({ item: 0, keyword: 3, word: 2, person: 0, recent: 1 });
    expect(keptOffer(judgement(5, "situation-rules", "r1"))).toBeNull();
    expect(keptOffer(judgement(6, "room-memories", "r2", null))).toBeNull();
  });

  test("an instruction's sort reads in the owner's words, an unknown one as another instruction with its key for the tooltip, and none as a quiet instruction", () => {
    expect(sortLabel(wording, "run_state")).toBe(wording("room.label.sort_run_state"));
    expect(sortLabel(wording, "new_kind")).toBe(wording("room.label.sort_other"));
    expect(sortCode("new_kind")).toBe("new_kind");
    expect(sortCode("run_state")).toBeNull();
    expect(sortLabel(wording, null)).toBe(wording("room.label.quiet_instruction"));
    expect(sortCode(null)).toBeNull();
  });

  test("an instruction's whole text reads its recorded facts as names and values, and its words as written", () => {
    const facts = { state: "queue-waiting", workers: [{ worker: WORKER, cwd: "/repo", waiting: 1 }, { worker: "helper", waiting: 0 }], tags: ["a", 2, null], held: [], note: {} };
    const text = `${KO.line_153}${JSON.stringify(facts)}${KO.line_153_2}`;

    expect(instructionParts(text)).toEqual([
      { kind: "words", text: KO.line_156 },
      {
        kind: "facts",
        rows: [
          { label: "state", value: "queue-waiting" },
          { label: "workers 1 › worker", value: "worker" },
          { label: "workers 1 › cwd", value: "/repo" },
          { label: "workers 1 › waiting", value: "1" },
          { label: "workers 2 › worker", value: "helper" },
          { label: "workers 2 › waiting", value: "0" },
          { label: "tags", value: "a, 2, null" },
          { label: "held", value: "[]" },
          { label: "note", value: "{}" },
        ],
      },
      { kind: "words", text: KO.line_171 },
      { kind: "facts", rows: [{ label: "", value: "1, 2" }] },
    ]);
  });

  test("a text with no facts in it is one stretch of words", () => {
    expect(instructionParts(KO.line_177)).toEqual([{ kind: "words", text: KO.line_177 }]);
  });

  test("and a gate that was asked, or left no offer, says nothing of it", () => {
    expect(narrowedOffer(judgement(1, "room-memories", "r1"))).toBeNull();
    expect(narrowedOffer(judgement(2, "situation-rules", "r1"))).toBeNull();
    expect(narrowedOffer(judgement(3, "people-search", "r1", null))).toBeNull();
  });
});

// The road is what the item this screen serves was asked to measure: which provider answered, and
// what was waited out before it.
describe("how a road reads", () => {
  test("says how it ended in the owner's words, and one it does not know as another result with its code for the tooltip", () => {
    expect(roadOutcome(wording, "answered")).toBe(wording("room.label.road_answered"));
    expect(roadOutcome(wording, "timeout")).toBe(KO.line_192);
    expect(roadOutcome(wording, "busy-skip")).toBe(wording("room.label.road_busy_skip"));
    expect(roadOutcome(wording, "stopped")).toBe(KO.line_194);
    expect(roadOutcome(wording, "something-new")).toBe(wording("room.label.road_outcome_other"));
    expect(roadOutcomeCode("something-new")).toBe("something-new");
    expect(roadOutcomeCode("answered")).toBeNull();
  });

  test("names a stage it does not know as another stage, its code kept for the tooltip alone", () => {
    expect(stageLabel(wording, "room-rules")).toBe(wording("gates.label.room_rules"));
    expect(stageCode("room-rules")).toBeNull();
    expect(stageLabel(wording, "stage-z")).toBe(wording("room.label.stage_other"));
    expect(stageCode("stage-z")).toBe("stage-z");
  });

  test("names the provider and its model, and the provider alone where the road named no model", () => {
    expect(roadName({ id: 1, provider: "registered", model: "model-a", outcome: "answered", ms: 1_300 }))
      .toBe("registered · model-a");
    expect(roadName({ id: 2, provider: "stand-in", model: "", outcome: "unavailable", ms: 1 })).toBe("stand-in");
  });
});

// What a picker's model answered of a line, in the console's words (docs/web.md, the room screen's verdict cards).
describe("a judgement line's answer", () => {
  test("a yes or a no is a state word, and an unread answer says so", () => {
    expect(lineAnswer(wording, "yes")).toBe(wording("room.label.judgement_yes"));
    expect(lineAnswer(wording, "no")).toBe(wording("room.label.judgement_no"));
    expect(lineAnswer(wording, null)).toBe(wording("room.label.judgement_unread"));
    expect(lineKept("yes")).toBe(true);
    expect(lineKept("no")).toBe(false);
  });

  test("a rule's answer names whether it applies and whether it is spent", () => {
    expect(lineAnswer(wording, "applies: yes, spent: no")).toBe(
      `${wording("room.label.judgement_applies")} ${wording("room.label.judgement_yes")} · ${wording("room.label.judgement_spent")} ${wording("room.label.judgement_no")}`
    );
    expect(lineKept("applies: yes, spent: no")).toBe(true);
  });

  test("an answer of another shape stands as its own words", () => {
    expect(lineAnswer(wording, "maybe later")).toBe("maybe later");
  });
});

describe("a record's card", () => {
  const mark = { id: 7, chatId: 5, messageId: "11", stage: "chat", verdict: "REPLY", createdAt: 1_007, round: "r1" };

  test("stands where the page placed it, with what its verdict read whole carries", () => {
    const read: Judgement = { ...mark, messageId: null, detail: "the stage's own words", ms: 120, roads: [] };

    expect(wholeOf(mark, read)).toEqual({ ...read, messageId: "11" });
  });

  test("not yet read stands its mark with nothing written under it", () => {
    expect(wholeOf(mark, undefined)).toEqual({ ...mark, detail: null });
  });
});

describe("where each verdict stands", () => {
  const at = (id: number, messageId: string, stage: string, verdict: string, round = "r1"): Judgement => ({ id, chatId: 5, messageId, stage, verdict, detail: null, createdAt: 1_000 + id, round });
  const messages = [
    { messageId: "10", agent: false, round: null },
    { messageId: "11", agent: true, round: "r1" },
    { messageId: "20", agent: true, round: "r2" }
  ];

  test("a person's message keeps what read it, and the answer takes its draft, its send and its checks", () => {
    const homed = homedJudgements(messages, [
      at(1, "10", "sanitizer", "CLEAN"),
      at(2, "10", "draft", "ROUND 1 final: answered"),
      at(3, "10", "chat", "REPLY: hi"),
      at(4, "11", "send", "SENT"),
      at(5, "11", "room-memories", "SKIP: no candidates"),
      at(6, "11", "output-format", "FOLD")
    ]);

    expect(homed.map((one) => [one.id, one.messageId])).toEqual([[1, "10"], [2, "11"], [3, "10"], [4, "11"], [5, "10"], [6, "11"]]);
  });

  test("a round the agent opened itself leaves its own word under nothing and its draft on its answer", () => {
    const homed = homedJudgements(messages, [at(7, "20", "chat", "REPLY: later", "r2"), at(8, "20", "draft", "END: message", "r2"), at(9, "10", "draft", "END: message", "r9")]);

    expect(homed.map((one) => [one.id, one.messageId])).toEqual([[8, "20"]]);
  });

  test("words a verdict for a person, never in the gate's own tokens", () => {
    const words = (verdict: string, stage = "room-memories") => verdictWords(wording, at(1, "10", stage, verdict));

    expect(words("SKIP: no candidates").words).toBe(wording("room.label.verdict_no_candidates"));
    expect(words("NONE").words).toBe(wording("room.label.verdict_none"));
    expect(words("PICK: a, b")).toEqual({ words: wording("room.label.verdict_picked"), names: ["a", "b"], tone: "neutral" });
    expect(words("p1-address, p1-pets", "people-search").names).toEqual(["p1-address", "p1-pets"]);
    expect(words("applies=x spent=", "situation-rules").words).toBe(wording("room.label.verdict_situation", { applies: "x", spent: wording("common.label.none") }));
    expect(words("CLEAN", "sanitizer").tone).toBe("success");
    expect(words("FAIL: The answer lets out something", "content-judge").tone).toBe("error");
    expect(words("SENT: 2 parts", "send").words).toBe(wording("room.label.verdict_sent_parts", { n: "2" }));
    expect(words("REPLY: again", "wording-again").words).toBe(wording("room.label.verdict_rewritten"));
    expect(words("The talk broke off there.", "system-documents").words).toBe(wording("room.label.verdict_unknown"));
    expect(secondsText(wording, 11_818)).toBe(wording("common.label.seconds", { n: "11.8" }));
  });
});
