import { describe, expect, test } from "bun:test";
import { wording } from "../../../apps/web/shared/wording";
import { stepRoomRounds } from "../../../apps/web/app/domain/events";
import { liveChip } from "../../../apps/web/app/domain/run-figures";

import type { RunState } from "../../../apps/web/app/domain/events";
import type { BotEvent, RunProgress } from "../../../apps/web/shared/types";
import { ROOM_ID } from "../../support/ids";

// A round's live chip as its pictures come (docs/web.md, the room screen's reasoning chip): a later send of the
// round, or a fresh picture of it, counts from nothing again, and the chip carries what the round counted before so
// its figure never falls back to a dash or a smaller number while the round goes on; the round's end lets it go.

const SPEAKER = { id: -1, name: "agent-a" };
let lastId = 100;

function progress(over: Partial<RunProgress> = {}): RunProgress {
  return { phase: "thinking", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: null, actions: [], droppedActions: 0, droppedContext: 0, ...over };
}

function event(type: string, more: Record<string, unknown> = {}): BotEvent {
  lastId += 1;

  return { id: lastId, at: 1_788_000_100 + lastId, type, chatId: ROOM_ID, messageId: null, speaker: SPEAKER, ...more } as BotEvent;
}

function chipOf(rooms: ReadonlyMap<number, RunState[]>): string {
  const run = rooms.get(ROOM_ID)?.[0];

  return run === undefined ? "none" : liveChip(wording, run.progress, run.carried ?? null).text;
}

describe("a round's live chip", () => {
  test("keeps what the round counted as a fresh picture and a later send count from nothing again", () => {
    let rooms: ReadonlyMap<number, RunState[]> = new Map();

    rooms = stepRoomRounds(rooms, event("run-started"));
    expect(chipOf(rooms)).toBe("—");

    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ phase: "tool", writtenTokens: 222 }) }));
    expect(chipOf(rooms)).toBe("~222");

    // The next picture starts over: the chip stands on what the round already counted, never on a dash.
    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress() }));
    expect(chipOf(rooms)).toBe("~222");

    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ phase: "writing", writtenTokens: 90 }) }));
    expect(chipOf(rooms)).toBe("~312");

    // A later send of the same round starts while it still stands: still no step back.
    rooms = stepRoomRounds(rooms, event("run-started"));
    expect(chipOf(rooms)).toBe("~312");

    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ writtenTokens: 8, spent: { inputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 } }) }));
    expect(chipOf(rooms)).toBe("~340");
  });

  test("lets the carried counts go with the round, so the next round counts from nothing", () => {
    let rooms: ReadonlyMap<number, RunState[]> = new Map();

    rooms = stepRoomRounds(rooms, event("run-started"));
    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ writtenTokens: 500 }) }));
    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress() }));
    expect(chipOf(rooms)).toBe("~500");

    rooms = stepRoomRounds(rooms, event("sent"));
    expect(chipOf(rooms)).toBe("none");

    rooms = stepRoomRounds(rooms, event("run-started"));
    expect(chipOf(rooms)).toBe("—");
  });

  test("a picture that only grows carries nothing", () => {
    let rooms: ReadonlyMap<number, RunState[]> = new Map();

    rooms = stepRoomRounds(rooms, event("run-started"));
    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ writtenTokens: 40 }) }));
    rooms = stepRoomRounds(rooms, event("run-progress", { progress: progress({ writtenTokens: 60, thinkingTokens: 10 }) }));

    expect(rooms.get(ROOM_ID)?.[0]?.carried).toBeUndefined();
    expect(chipOf(rooms)).toBe("~70");
  });
});
