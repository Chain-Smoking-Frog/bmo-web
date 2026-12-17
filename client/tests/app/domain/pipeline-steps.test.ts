import { describe, expect, test } from "bun:test";

import { stepRoomRounds } from "../../../apps/web/app/domain/events";

import type { PipelineStep, RunState } from "../../../apps/web/app/domain/events";
import type { BotEvent, RunProgress } from "../../../apps/web/shared/types";
import { ROOM_ID } from "../../support/ids";

// A round's step through its round's instruction pipeline (docs/web.md, the room screen's running line): each round's
// start puts the step on that round, the rows written as rounds are answered move nothing, and the pipeline's end
// takes the step away.

const thinking: RunProgress = { phase: "thinking", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: null, actions: [], droppedActions: 0, droppedContext: 0 };
const round: RunState = { messageId: "1", startedAt: 1_788_000_010, received: { messages: 1, instructions: 0 }, progress: thinking };

const MESSAGE: PipelineStep = { number: 1, count: 1, question: "message", input: "message" };
const REVIEW: PipelineStep = { number: 1, count: 2, question: "review", input: "system" };

let lastId = 10;

function started(number: number, count: number, question: string, input?: string): BotEvent {
  lastId += 1;

  return { id: lastId, at: 1_788_000_020, type: "draft", chatId: ROOM_ID, messageId: null, round: "round-1", number, count, question, kind: "start", ...(input === undefined ? {} : { input }) };
}

function row(number: number, kind: string, question: string, outcome = "answered"): BotEvent {
  lastId += 1;

  return { id: lastId, at: 1_788_000_020, type: "draft", chatId: ROOM_ID, messageId: null, round: "round-1", number, question, kind, outcome };
}

describe("the pipeline's events on the room's rounds", () => {
  test("each round's start puts the round on it with what it carries, its row moves nothing, and the end takes the step away", () => {
    let rooms: ReadonlyMap<number, RunState[]> = new Map([[ROOM_ID, [round]]]);

    rooms = stepRoomRounds(rooms, started(1, 1, "message", "message"));
    expect(rooms.get(ROOM_ID)?.[0]?.step).toEqual(MESSAGE);

    const answered = stepRoomRounds(rooms, row(1, "round", "message"));
    expect(answered).toBe(rooms);

    rooms = stepRoomRounds(rooms, started(1, 2, "review", "system"));
    expect(rooms.get(ROOM_ID)?.[0]?.step).toEqual(REVIEW);
    expect(rooms.get(ROOM_ID)?.[0]?.progress).toBe(thinking);

    rooms = stepRoomRounds(rooms, row(4, "end", "", "message"));
    expect(rooms.get(ROOM_ID)?.[0]).toEqual(round);
  });

  test("a start that names no input is the message round's", () => {
    const rooms = stepRoomRounds(new Map([[ROOM_ID, [round]]]), started(1, 1, "message"));

    expect(rooms.get(ROOM_ID)?.[0]?.step?.input).toBe("message");
  });

  // A round whose message round answers a wait tells that round's start and writes no row (the receiver's
  // docs/instruction.md); the step stands on it until the round ends, waiting on nothing.
  test("a start with no row after it leaves the round on that step until the round ends", () => {
    const rooms = stepRoomRounds(new Map([[ROOM_ID, [round]]]), started(1, 1, "message", "message"));

    expect(rooms.get(ROOM_ID)?.[0]?.step).toEqual(MESSAGE);
    expect(stepRoomRounds(rooms, { id: 99, at: 1_788_000_030, type: "waited", chatId: ROOM_ID, messageId: "1" }).get(ROOM_ID)).toBeUndefined();
  });

  test("a start that names no count is no step the line can stand", () => {
    const rooms: ReadonlyMap<number, RunState[]> = new Map([[ROOM_ID, [round]]]);
    const uncounted: BotEvent = { id: 98, at: 1_788_000_020, type: "draft", chatId: ROOM_ID, messageId: null, round: "round-1", number: 1, question: "message", kind: "start" };

    expect(stepRoomRounds(rooms, uncounted)).toBe(rooms);
    expect(stepRoomRounds(new Map(), started(1, 1, "message")).size).toBe(0);
  });
});
