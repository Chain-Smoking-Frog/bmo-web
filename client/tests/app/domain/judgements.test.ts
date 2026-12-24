import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { homedJudgements, roadName, roadOutcome, stageLabel, wholeOf } from "../../../apps/web/app/domain/judgements";

import type { Judgement } from "../../../apps/web/shared/types";
import KO from "../../fixtures/app/domain/judgements.test.ko.json";

// The road is what the item this screen serves was asked to measure: which provider answered, and
// what was waited out before it.
describe("how a road reads", () => {
  test("names the provider and its model, and the provider alone where the road named no model", () => {
    expect(roadName({ id: 1, provider: "registered", model: "model-a", outcome: "answered", ms: 1_300 }))
      .toBe("registered · model-a");
    expect(roadName({ id: 2, provider: "stand-in", model: "", outcome: "unavailable", ms: 1 })).toBe("stand-in");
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
});

test("says how it ended in the owner's words, and one it does not know as another result", () => {
  expect(roadOutcome(wording, "answered")).toBe(wording("room.label.road_answered"));
  expect(roadOutcome(wording, "timeout")).toBe(KO.line_192);
  expect(roadOutcome(wording, "busy-skip")).toBe(wording("room.label.road_busy_skip"));
  expect(roadOutcome(wording, "stopped")).toBe(KO.line_194);
  expect(roadOutcome(wording, "something-new")).toBe(wording("room.label.road_outcome_other"));
});

test("names a stage it does not know as another stage", () => {
  expect(stageLabel(wording, "room-rules")).toBe(wording("gates.label.room_rules"));
  expect(stageLabel(wording, "stage-z")).toBe(wording("room.label.stage_other"));
});
