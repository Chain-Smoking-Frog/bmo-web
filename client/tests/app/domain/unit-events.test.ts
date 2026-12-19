import { describe, expect, test } from "bun:test";

import { agencyEvent, jobEvent, voiceEvent } from "../../../apps/web/app/domain/unit-events";

// bmo-job's and the agency's events read into the console's own, so a screen that reads back on the TODO, a work
// order, an item's talk or a round ending hears them as it hears the receiver's.

describe("bmo-job's events", () => {
  test("the queue moving is the TODO moving", () => {
    expect(jobEvent({ id: 3, at: 1_790_000_000_000, kind: "queue_moved", detail: "worker-b" })).toEqual({
      id: 3,
      at: 1_790_000_000_000,
      type: "todo",
      chatId: 0,
      messageId: null
    });
  });

  test("the talk moving is that item's talk", () => {
    expect(jobEvent({ id: 5, at: 1, kind: "talk_moved", item: 41, failure: "resting" })).toMatchObject({ type: "todo-talk", todoId: 41 });
  });

  test("an event with no number, an order and a kind the console reads nothing of are nothing", () => {
    expect(jobEvent({ at: 1, kind: "queue_moved" })).toBeNull();
    expect(jobEvent({ id: 6, at: 1, kind: "order_changed", order: {} })).toBeNull();
    expect(jobEvent({ id: 15, at: 2, kind: "work-order.changed", data: { itemId: 41, state: "active" } })).toBeNull();
    expect(jobEvent({ id: 7, at: 1, kind: "something_else" })).toBeNull();
  });

  test("a member the stream names by its kind is the TODO or that item's talk", () => {
    // An item's change names the item, so the panel reads its line alone; an item made or let go changes which lines
    // the board holds and names none (docs/web.md, the TODO panel's section).
    expect(jobEvent({ id: 9, at: 2, kind: "item.changed", data: { id: 41, title: "a row" } })).toEqual({
      id: 9,
      at: 2,
      type: "todo",
      chatId: 0,
      messageId: null,
      todoId: 41
    });
    expect(jobEvent({ id: 9, at: 2, kind: "item.created", data: { id: 42, title: "a row" } })).toEqual({ id: 9, at: 2, type: "todo", chatId: 0, messageId: null });
    expect(jobEvent({ id: 9, at: 2, kind: "lease.created", data: { id: 5, itemId: 41 } })?.todoId).toBe(41);
    expect(jobEvent({ id: 10, at: 2, kind: "queue.changed", data: { name: "todo" } })?.type).toBe("todo");
    expect(jobEvent({ id: 13, at: 2, kind: "note.created", data: { id: 4, itemId: 41 } })).toMatchObject({ type: "todo-talk", todoId: 41 });
    expect(jobEvent({ id: 14, at: 2, kind: "subscription.changed", data: { id: 4 } })).toBeNull();
  });
});

describe("the agency's runs", () => {
  test("a session that changed names its run", () => {
    expect(agencyEvent({ id: 28, at: 1_790_000_000_100, kind: "session.changed", data: { session: "worker-b", run: "run-a", at: 1_790_000_000_000 } })).toEqual({
      id: 28,
      at: 1_790_000_000_000,
      type: "agency-run",
      chatId: 0,
      messageId: null,
      agent: null,
      run: "run-a"
    });
  });

  test("another kind, or a session that changed naming no run, is read as a run of no name", () => {
    expect(agencyEvent({ kind: "round-question", session: "worker-b", run: "run-a" })).toBeNull();
    expect(agencyEvent({ id: 5, at: 9, kind: "session.changed", data: { session: "worker-b" } })).toMatchObject({ type: "agency-run", run: null });
  });

  test("the stream's own kind and what it carries name the run, the job or the account", () => {
    expect(agencyEvent({
      id: 29,
      at: 1_790_000_000_100,
      kind: "job.created",
      data: { id: 8, roomId: -100_387_496_9077, state: "starting", startedAt: 1_790_000_000_000 }
    })).toEqual({
      id: 29,
      at: 1_790_000_000_000,
      type: "worker-run",
      chatId: -100_387_496_9077,
      messageId: null
    });
    // A job of an item names the item, whose line the TODO panel reads alone.
    expect(agencyEvent({ id: 31, at: 1, kind: "job.changed", data: { id: 8, roomId: null, itemId: 41, startedAt: 1 } })?.todoId).toBe(41);

    for (const kind of ["account.changed", "account-login-notice"]) {
      expect(agencyEvent({ id: 30, at: 1, kind, data: { account: "4" } })).toEqual({ id: 30, at: 1, type: "agency-account", chatId: 0, messageId: null });
    }
  });

  test("a supervisor's background work beginning or ending names the room it was launched in", () => {
    const work = { task: "a1", kind: "subagent", description: "Fetch the files", command: null, roomId: -7, agentName: "agent-a", launchedAt: 5, status: "running" };

    expect(agencyEvent({ id: 40, at: 9, kind: "background-work.created", data: work })).toEqual({ id: 40, at: 9, type: "agency-background", chatId: -7, messageId: null });
    expect(agencyEvent({ id: 41, at: 12, kind: "background-work.ended", data: { ...work, roomId: null, status: "lost" } })).toMatchObject({ type: "agency-background", chatId: 0 });
  });

  test("a run or a session that moved names its agent and its run, where the event carries them", () => {
    expect(agencyEvent({ id: 31, at: 7, kind: "run.changed", data: { id: 4, agentName: "worker-b", unitName: "run-a" } })).toEqual({
      id: 31,
      at: 7,
      type: "agency-run",
      chatId: 0,
      messageId: null,
      agent: "worker-b",
      run: "run-a"
    });
    expect(agencyEvent({ id: 32, at: 8, kind: "session.created", data: { agentName: "worker-b" } })).toMatchObject({ type: "agency-run", agent: "worker-b", run: null });
    expect(agencyEvent({ id: 33, at: 9, kind: "run.stopped", data: { id: 4 } })).toMatchObject({ type: "agency-run", agent: null, run: null });
  });
});

// The voice engine's briefing events (its docs/boundary-api.md, 「Events」), as the screens read them.
describe("the voice engine's briefings", () => {
  test("an ended briefing names its room, its line, its kind and where it stands", () => {
    expect(voiceEvent({
      id: 40,
      at: 1_800_000_000_000,
      kind: "briefing.ended",
      data: { id: 7, chatId: 42, messageId: 548, kind: "summary", title: "t", state: "done", durationMs: 9000, plays: true, voiceMessageId: null, synthesisId: 3, soundAt: 1_799_999_990_000, finishedAt: 1_799_999_999_000 }
    })).toEqual({
      id: 40,
      at: 1_800_000_000_000,
      type: "voice-briefing",
      chatId: 42,
      messageId: "548",
      phase: "ended",
      voice: { id: 7, chatId: 42, messageId: "548", kind: "summary", title: "t", state: "done", durationMs: 9000, plays: true, voiceMessageId: null, spoken: true, soundAt: 1_799_999_990_000, finishedAt: 1_799_999_999_000 }
    });
  });

  test("a briefing told sounding is the phase sounding, still waiting on its end", () => {
    expect(voiceEvent({ id: 41, at: 5, kind: "briefing.sounding", data: { id: 7, chatId: 42, messageId: 548, kind: "summary", state: "speaking", plays: true, synthesisId: 3, soundAt: 4 } })).toMatchObject({
      type: "voice-briefing",
      phase: "sounding",
      voice: { id: 7, state: "waiting", durationMs: null, soundAt: 4, finishedAt: null, spoken: true }
    });
  });

  test("a briefing ends done, failed or stopped, and any other state of the engine's is still waiting", () => {
    const stateOf = (state: unknown) => {
      const event = voiceEvent({ id: 1, at: 1, kind: "briefing.ended", data: { id: 7, chatId: 42, messageId: 548, kind: "full", state } });

      return event?.type === "voice-briefing" ? event.voice.state : null;
    };

    expect(["done", "failed", "stopped", "speaking", undefined].map(stateOf)).toEqual(["done", "failed", "stopped", "waiting", "waiting"]);
  });

  test("a kind of no briefing, or a briefing that does not read, is none", () => {
    expect(voiceEvent({ id: 1, at: 1, kind: "synthesis.ended", data: { id: 1, chatId: 2 } })).toBeNull();
    expect(voiceEvent({ id: 1, at: 1, kind: "briefing.created", data: { chatId: 2 } })).toBeNull();
  });

  test("a stop names the room whose briefings it stopped, or none for every room's, and the briefings", () => {
    const at = 1_800_000_000_000;

    expect(voiceEvent({ id: 41, at, kind: "briefings.stopped", data: { chatId: 42, briefingIds: [7, 8] } })).toEqual({
      id: 41, at, type: "voice-briefings-stopped", chatId: 0, messageId: null, stoppedRoom: 42, briefingIds: [7, 8]
    });
    expect(voiceEvent({ id: 42, at, kind: "briefings.stopped", data: { chatId: null, briefingIds: [] } })).toMatchObject({ stoppedRoom: null, briefingIds: [] });
    expect(voiceEvent({ id: 43, at, kind: "briefings.stopped", data: { briefingIds: [9] } })).toMatchObject({ stoppedRoom: null, briefingIds: [9] });
    expect(voiceEvent({ id: 44, at, kind: "briefings.stopped", data: { chatId: "42", briefingIds: [] } })).toBeNull();
  });
});
