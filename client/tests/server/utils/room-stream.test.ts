import { describe, expect, test } from "bun:test";

import { administratorStreamFilter, changesRoomList, movedRoomOf, ownConsoleWord, roomFrame, roomStreamFilter, streamTalks, talkWordsOf } from "../../../apps/web/server/utils/room-stream";
import { ROOM_ID } from "../../support/ids";

import type { UnitRoomReads } from "../../../apps/web/server/utils/unit-frame-rooms";

// The bot's stream as a user who reads only some rooms hears it (docs/web.md, 「Access」).

const rooms = new Set([ROOM_ID]);

function bot(event: Record<string, unknown>): string {
  return `id: ${String(event.id)}\nevent: bot\ndata: ${JSON.stringify(event)}\n\n`;
}

function data(frame: string | null): unknown {
  return frame === null ? null : JSON.parse(/^data: (.*)$/m.exec(frame)![1]!);
}

const round = { chatId: ROOM_ID, since: 5, messages: 2, instructions: 1, waiting: { job: 9 }, stop: { execution: 4 } };
const picture = {
  at: 7,
  runs: [{ agent: "search" }],
  compacting: [{ chatId: ROOM_ID }],
  rounds: [round, { ...round, chatId: -200 }],
  queued: [{ chatId: ROOM_ID, messageId: 13, since: 6 }, { chatId: -200, messageId: 2, since: 6 }]
};

describe("the bot's stream cut to the rooms a user reads", () => {
  test("a room's news carries the room, the message and who answered, and nothing else", () => {
    expect(data(roomFrame(bot({ id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 }), rooms)))
      .toEqual({ id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 });
    expect(data(roomFrame(bot({ id: 4, at: 1, type: "run-started", chatId: ROOM_ID, messageId: 12, received: { messages: 2, instructions: 1 }, speaker: { id: 8, name: "Carol" } }), rooms)))
      .toEqual({ id: 4, at: 1, type: "run-started", chatId: ROOM_ID, messageId: 12, received: { messages: 2, instructions: 1 }, speaker: { id: 8, name: "Carol" } });
    expect(data(roomFrame(bot({ id: 5, at: 1, type: "run-failed", chatId: ROOM_ID, messageId: null, detail: "engine refused", round: "r1" }), rooms)))
      .toEqual({ id: 5, at: 1, type: "run-failed", chatId: ROOM_ID, messageId: null });
    expect(data(roomFrame(bot({ id: 10, at: 1, type: "room-removed", chatId: ROOM_ID, messageId: null }), rooms)))
      .toEqual({ id: 10, at: 1, type: "room-removed", chatId: ROOM_ID, messageId: null });
  });

  test("who writes and who is here pass in the rooms read with no id, and never from another room", () => {
    const present = (event: Record<string, unknown>): string => `event: bot\ndata: ${JSON.stringify(event)}\n\n`;
    const typing = { id: null, at: 1, type: "typing", chatId: ROOM_ID, messageId: null, who: { kind: "account", account: 4 }, on: true, lastsMs: 6000 };
    const answering = { id: null, at: 1, type: "typing", chatId: ROOM_ID, messageId: null, who: { kind: "answerer" }, speaker: { id: 87, name: "agent-a" }, on: true, lastsMs: null };
    const presence = { id: null, at: 1, type: "presence", chatId: ROOM_ID, messageId: null, who: { kind: "person", via: "chat-a", personId: 7 }, state: "away", lastSeenAt: 900 };
    const typed = roomFrame(present(typing), rooms);

    expect(typed).not.toMatch(/^id:/m);
    expect(data(typed)).toEqual(typing);
    expect(data(roomFrame(present(answering), rooms))).toEqual(answering);
    expect(data(roomFrame(present(presence), rooms))).toEqual(presence);
    expect(roomFrame(present({ ...typing, chatId: -200 }), rooms)).toBeNull();
    expect(roomFrame(present({ ...presence, chatId: -200 }), rooms)).toBeNull();
  });

  test("a supervisor's loop passes in the rooms read with what it says of the loop and nothing more", () => {
    const loop = { id: null, at: 1, type: "loop", chatId: ROOM_ID, messageId: null, speaker: { id: null, name: "agent-a" }, on: true, since: 900, movedAt: 950, here: false };
    const frame = (event: Record<string, unknown>): string => `event: bot\ndata: ${JSON.stringify(event)}\n\n`;
    const passed = roomFrame(frame({ ...loop, detail: "words of the work" }), rooms);

    expect(passed).not.toMatch(/^id:/m);
    expect(data(passed)).toEqual(loop);
    expect(roomFrame(frame({ ...loop, chatId: -200 }), rooms)).toBeNull();
  });

  test("a loop's work reaches a member only in the person's own room with the supervisor, and the administrator wherever it is sent", () => {
    const work = { said: "Reading the plan.", tools: [{ name: "Bash", text: "cat plan.md", state: null }] };
    const loop = { id: null, at: 1, type: "loop", chatId: ROOM_ID, messageId: null, speaker: { id: null, name: "agent-a" }, on: true, since: 900, movedAt: 950, here: true, state: "command", tokens: 40 };
    const frame = (event: Record<string, unknown>): string => `event: bot\ndata: ${JSON.stringify(event)}\n\n`;

    for (const group of [{ ...loop, work }, { ...loop, alone: false, work }]) {
      const passed = roomFrame(frame(group), rooms);

      expect(data(passed)).toEqual(loop);
      expect(passed).not.toContain("plan");
    }

    const widened = { said: work.said, tools: [{ ...work.tools[0], detail: "more" }], detail: "more" };

    expect(data(roomFrame(frame({ ...loop, here: false, alone: true, work: widened }), rooms))).toEqual({ ...loop, here: false, work });

    const administrator = administratorStreamFilter(rooms, { id: 1, name: "account-a", talks: new Set() });

    expect(administrator.frame!(frame({ ...loop, alone: false, work }))).toBe(true);
  });

  test("a round's progress in a room read passes as its phase and counts alone, none of its steps", () => {
    const progress = {
      phase: "tool",
      tool: "Bash",
      thinkingTokens: 1_200,
      contextTokens: 40_000,
      cacheReadTokens: 38_000,
      requestId: "req_1",
      spent: { inputTokens: 12, cacheReadTokens: 38_000, cacheWriteTokens: 900 },
      writtenTokens: 300,
      actions: [{ kind: "tool", name: "Bash" }],
      droppedActions: 0,
      droppedContext: 0,
      thinking: "a thought"
    };
    const passed = JSON.parse(roomFrame(bot({ id: 7, at: 1, type: "run-progress", chatId: ROOM_ID, messageId: null, progress }), rooms)!.split("data: ")[1]!);

    expect(passed.progress).toEqual({
      phase: "thinking",
      tool: null,
      thinkingTokens: 1_200,
      contextTokens: 40_000,
      cacheReadTokens: 38_000,
      requestId: null,
      spent: { inputTokens: 12, cacheReadTokens: 38_000, cacheWriteTokens: 900 },
      writtenTokens: 300,
      actions: [],
      droppedActions: 0,
      droppedContext: 0
    });
    expect(roomFrame(bot({ id: 7, at: 1, type: "run-progress", chatId: -200, messageId: null, progress }), rooms)).toBeNull();
  });

  test("another room's news, the verdicts and the queue never pass", () => {
    for (const event of [
      { id: 6, at: 1, type: "message", chatId: -200, messageId: 1 },
      { id: 11, at: 1, type: "room-removed", chatId: -200, messageId: null },
      { id: 8, at: 1, type: "judgement", chatId: ROOM_ID, messageId: 12, stage: "gate", verdict: "pass" },
      { id: 9, at: 1, type: "todo", chatId: 0, messageId: null }
    ]) {
      expect(roomFrame(bot(event), rooms)).toBeNull();
    }
  });

  test("the bot's picture keeps only the rounds going in the rooms read, how much each was handed, and the message each holds queued", () => {
    const cut = {
      at: 7,
      compacting: [],
      rounds: [{ chatId: ROOM_ID, since: 5, messages: 2, instructions: 1 }],
      queued: [{ chatId: ROOM_ID, messageId: 13, since: 6 }]
    };

    expect(data(roomFrame(`event: live\ndata: ${JSON.stringify(picture)}\n\n`, rooms))).toEqual(cut);
    expect(data(roomFrame(bot({ id: 10, at: 7, type: "live", chatId: 0, messageId: null, live: picture }), rooms)))
      .toEqual({ id: 10, at: 7, type: "live", chatId: 0, messageId: null, live: cut });
  });

  test("the relay passes the run's word and the stopping word as they are, and of the console's own only the words that carry nothing", () => {
    const filter = roomStreamFilter(rooms);

    expect(filter.frame!("event: run\ndata: {\"run\":\"a\"}\n\n")).toBe(true);
    expect(filter.frame!("event: stopping\ndata: {}\n\n")).toBe(true);
    expect(filter.frame!(bot({ id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 }))).toBe(false);
    expect(filter.consoleEvent!({ name: "mail", data: { account: "a" } })).toBe(false);
    expect(filter.consoleEvent!({ name: "deploy", data: {} })).toBe(true);
    expect(filter.consoleEvent!({ name: "sidebar-counts", data: {} })).toBe(true);
    expect(filter.consoleEvent!({ name: "usage", data: {} })).toBe(true);
  });

  test("a room read and a change of rooms reach the login they name alone, and every other word is the filter's to judge", () => {
    const own = ownConsoleWord({ id: 12, name: "account-a" });

    expect(own({ name: "rooms", data: { account: 12 } })).toBe(true);
    expect(own({ name: "rooms", data: { account: 13 } })).toBe(false);
    expect(own({ name: "live-voice", data: { account: 12 } })).toBe(true);
    expect(own({ name: "live-voice", data: { account: 13 } })).toBe(false);
    expect(own({ name: "room-read", data: { user: "account-a", chatId: ROOM_ID } })).toBe(true);
    expect(own({ name: "room-read", data: { user: "account-b", chatId: ROOM_ID } })).toBe(false);
    expect(own({ name: "deploy", data: {} })).toBeNull();
    // A login standing before the account model has no account, so no account's rooms are its news.
    expect(ownConsoleWord({ id: null, name: "console" })({ name: "rooms", data: { account: 12 } })).toBe(false);
    expect(ownConsoleWord({ id: null, name: "console" })({ name: "live-voice", data: { account: 12 } })).toBe(false);
  });

  test("a message arriving and a room removed or cleared change the room list, and a round going does not", () => {
    const frame = (type: string, extra: Record<string, unknown> = {}) => bot({ id: 3, at: 1, type, chatId: ROOM_ID, messageId: null, ...extra });

    expect(["message", "room-removed", "room-cleared"].map((type) => changesRoomList(frame(type)))).toEqual([true, true, true]);
    expect(changesRoomList(frame("run-progress", { progress: { actions: [{ kind: "tool", name: "message" }] } }))).toBe(false);
    expect(changesRoomList("event: live\ndata: {}\n\n")).toBe(false);
  });

  test("each frame is cut to the rooms as they stand when it passes, so a room taken away falls silent at once", () => {
    const held = new Set([ROOM_ID]);
    const derived = roomStreamFilter(held).derived!();
    const message = bot({ id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 });

    expect(derived(message)).toHaveLength(1);

    held.delete(ROOM_ID);

    expect(derived(message)).toEqual([]);
  });
});

describe("a room given another number", () => {
  const moved = bot({ id: 12, at: 1, type: "room-moved", chatId: -100, toRoomId: -200, messageId: null });
  const told = { id: 12, at: 1, type: "room-moved", chatId: -100, messageId: null };

  test("is told a reader of either number, by the old one alone, and nobody else", () => {
    for (const reads of [new Set([-100]), new Set([-200])]) {
      const administrator = administratorStreamFilter(reads, { id: 1, name: "boss", talks: new Set<string>() });

      expect(roomStreamFilter(reads).derived!()(moved).map(data)).toEqual([told]);
      expect(administrator.frame!(moved)).toBe(false);
      expect(administrator.derived!()(moved).map(data)).toEqual([told]);
    }

    const other = new Set([-300]);

    expect(roomStreamFilter(other).derived!()(moved)).toEqual([]);
    expect(administratorStreamFilter(other, { id: 1, name: "boss", talks: new Set<string>() }).derived!()(moved)).toEqual([]);
  });

  test("is read off its own frame alone", () => {
    expect(movedRoomOf(moved)).toBe(-100);
    expect(movedRoomOf(bot({ id: 13, at: 1, type: "room-removed", chatId: -100, messageId: null }))).toBeNull();
    expect(movedRoomOf("event: live\ndata: {}\n\n")).toBeNull();
  });
});

// What the administrator's stream reads of bmo-job and the agency to tell a frame's room: item 41 is filed in his room,
// item 42 in another room and item 43 under a scope that is no room; question 51 in another room; the agency's session
// "session-a" is held in his room, "session-b" in another and "session-c" in none; anything else cannot be read.
const reads: UnitRoomReads & { asked: string[] } = {
  asked: [],
  async itemScope(item) {
    this.asked.push(`item ${item}`);

    const scopes: Record<number, string | null> = { 41: String(ROOM_ID), 42: "-200", 43: "release" };

    if (!(item in scopes)) throw new Error("not-found");

    return scopes[item]!;
  },
  async questionScope(question) {
    this.asked.push(`question ${question}`);

    if (question !== 51) throw new Error("not-found");

    return "-200";
  },
  async sessionRoom(session) {
    this.asked.push(`session ${session}`);

    const held: Record<string, number | null> = { "session-a": ROOM_ID, "session-b": -200, "session-c": null };

    if (!(session in held)) throw new Error("not-found");

    return held[session]!;
  }
};

describe("the administrator's stream cut to his own rooms", () => {
  const filter = administratorStreamFilter(rooms, { id: 1, name: "account-a", talks: new Set<string>() }, reads);

  test("his rooms' news, a round's steps and verdicts pass whole, and so does news that names no room, never another room's", () => {
    for (const event of [
      { id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 },
      { id: 7, at: 1, type: "run-progress", chatId: ROOM_ID, messageId: null, progress: { phase: "tool", tool: "Bash" } },
      { id: 8, at: 1, type: "judgement", chatId: ROOM_ID, messageId: 12, stage: "gate", verdict: "pass" },
      { id: 9, at: 1, type: "todo", chatId: 0, messageId: null }
    ]) {
      expect(filter.frame!(bot(event))).toBe(true);
    }

    for (const event of [
      { id: 6, at: 1, type: "message", chatId: -200, messageId: 1 },
      { id: 8, at: 1, type: "judgement", chatId: -200, messageId: 2, stage: "gate", verdict: "pass" }
    ]) {
      expect(filter.frame!(bot(event))).toBe(false);
    }
  });

  test("the bot's picture keeps all but another room's", () => {
    expect(filter.units).toBe(true);
    expect(filter.frame!(`event: live\ndata: ${JSON.stringify(picture)}\n\n`)).toBe(false);

    const cut = { ...picture, rounds: [round], queued: [{ chatId: ROOM_ID, messageId: 13, since: 6 }] };
    const derived = filter.derived!();

    expect(derived(`event: live\ndata: ${JSON.stringify(picture)}\n\n`).map(data)).toEqual([cut]);
    expect(derived(bot({ id: 10, at: 7, type: "live", chatId: 0, messageId: null, live: picture })).map(data))
      .toEqual([{ id: 10, at: 7, type: "live", chatId: 0, messageId: null, live: cut }]);
    expect(derived(bot({ id: 3, at: 1, type: "message", chatId: ROOM_ID, messageId: 12 }))).toEqual([]);
  });

  const agency = (kind: string, data: Record<string, unknown>) => `event: agency\ndata: ${JSON.stringify({ id: 4, kind, data })}\n\n`;
  const job = (kind: string, data: Record<string, unknown>) => `event: job\ndata: ${JSON.stringify({ id: 5, kind, data })}\n\n`;
  const signal = new AbortController().signal;
  const passes = async (frames: string[], judged = filter) => await Promise.all(frames.map(async (frame) => await judged.unitFrame!(frame, signal)));

  test("bmo-job's frames pass where their scope names no room or his, a member under an item or a question by theirs", async () => {
    reads.asked.length = 0;

    expect(
      await passes([
        job("queue.changed", { name: "queue-a" }),
        job("item.changed", { id: 44, scope: String(ROOM_ID) }),
        job("item.changed", { id: 45, scope: "-200" }),
        job("item.created", { id: 46, scope: null }),
        job("question.created", { id: 52, scope: "-200", itemId: null }),
        job("note.created", { id: 1, itemId: 41, text: "a note" }),
        job("note.created", { id: 2, itemId: 42, text: "a note" }),
        job("report.created", { id: 3, itemId: 43, body: "a report" }),
        job("note.created", { id: 4, itemId: 45, text: "a note" }),
        job("reply.created", { id: 5, questionId: 51, text: "a reply" }),
        job("note.created", { id: 6, itemId: 99, text: "a note" }),
        job("lease.created", { id: 7, itemId: 45, item: { id: 45, scope: "-200" } })
      ])
    ).toEqual([true, true, false, true, false, true, false, true, false, false, false, false]);
    // An item the stream told of is not read again; one that cannot be read tells nothing.
    expect(reads.asked.sort()).toEqual(["item 41", "item 42", "item 43", "item 99", "question 51"]);
  });

  test("the agency's frames pass where they are of his room or carry nothing of a room, and a send by its session's", async () => {
    reads.asked.length = 0;

    expect(
      await passes([
        agency("supervisor.changed", { name: "agent-a" }),
        agency("slot-request.changed", { token: "t", title: "a title" }),
        agency("account.changed", { account: "claude-a", name: "claude-01" }),
        agency("job.created", { roomId: ROOM_ID }),
        agency("job.created", { roomId: -200 }),
        agency("job.changed", { id: 8, itemId: 42 }),
        agency("job.changed", { id: 9, itemId: 43 }),
        agency("background-work.created", { roomId: -200 }),
        agency("session.changed", { session: "session-a", run: "run-a", at: 1 }),
        agency("session.changed", { session: "session-b", run: "run-b", at: 1 }),
        agency("session.changed", { session: "session-c", run: "run-c", at: 1 }),
        agency("session.changed", { session: "session-d", run: "run-d", at: 1 }),
        agency("run.changed", { agentName: "agent-a" }),
        `event: voice\ndata: ${JSON.stringify({ id: 6, kind: "briefing.created", data: { id: 1, chatId: -200 } })}\n\n`,
        `event: voice\ndata: ${JSON.stringify({ id: 7, kind: "briefings.stopped", data: {} })}\n\n`
      ])
    ).toEqual([true, true, true, true, false, false, true, false, true, false, false, false, false, false, true]);
    expect(reads.asked.filter((one) => one.startsWith("session")).sort()).toEqual(["session session-a", "session session-b", "session session-c", "session session-d"]);
  });

  test("a deletion carrying only its key names no room unless the stream told its room, and nothing is read for it", async () => {
    reads.asked.length = 0;

    // Item 48 the stream tells stands in another room; item 47 and question 53 it never told of.
    expect(
      await passes([job("item.changed", { id: 48, scope: "-200" }), job("item.deleted", { id: 48 }), job("item.deleted", { id: 47 }), job("question.deleted", { id: 53 })])
    ).toEqual([false, false, true, true]);
    expect(reads.asked).toEqual([]);
  });

  test("a burst of frames about one member waits on one read, handed the frame's signal", async () => {
    const session = Promise.withResolvers<number | null>();
    const asked: { session: string; signal: AbortSignal | undefined }[] = [];
    const slow = administratorStreamFilter(
      rooms,
      { id: 1, name: "account-a", talks: new Set<string>() },
      {
        ...reads,
        async sessionRoom(one, given) {
          asked.push({ session: one, signal: given });

          return await session.promise;
        }
      }
    );
    const burst = passes(
      [1, 2, 3].map((at) => agency("session.changed", { session: "session-z", run: `run-${at}`, at })),
      slow
    );

    session.resolve(ROOM_ID);

    expect(await burst).toEqual([true, true, true]);
    expect(asked).toEqual([{ session: "session-z", signal }]);
  });

  test("a send in a session the stream told of is judged by the room the session named", async () => {
    reads.asked.length = 0;

    expect(await passes([agency("session.created", { id: "session-e", roomId: -200 }), agency("session.changed", { session: "session-e", run: "run-e", at: 1 })])).toEqual([false, false]);
    expect(reads.asked).toEqual([]);
  });

  test("of the console's words, one naming another account or login and a talk his sections do not open are dropped", () => {
    const opened = administratorStreamFilter(rooms, { id: 1, name: "account-a", talks: talkWordsOf("every") });
    const words = [
      { name: "mail", data: { account: 2 } },
      { name: "mail", data: { user: "account-b" } },
      { name: "mail", data: { account: 1, user: "account-a" } },
      { name: "document-talk", data: { document: "docs/a.md" } },
      { name: "document-translation", data: { document: "docs/a.md" } },
      { name: "deploy", data: {} }
    ];

    expect(words.map((word) => filter.consoleEvent!(word))).toEqual([false, false, true, false, true, true]);
    expect(opened.consoleEvent!({ name: "document-talk", data: { document: "docs/a.md" } })).toBe(true);
  });
});

describe("the talks a reader's sections open", () => {
  test("are a document's under the documents section and an item's under the live section, each read alone", () => {
    expect([...talkWordsOf("every")].sort()).toEqual(["document-talk", "todo-talk"]);
    expect([...talkWordsOf({ documents: { read: true, write: false } })]).toEqual(["document-talk"]);
    expect([...talkWordsOf({ live: { read: true, write: true } })]).toEqual(["todo-talk"]);
    expect([...talkWordsOf({})]).toEqual([]);
  });

  test("are every one for the administrator, and none for a login naming no user or whose sections cannot be read", async () => {
    const asked: string[] = [];
    const sections = async (key: string) => {
      asked.push(key);

      return { documents: { read: true, write: false } };
    };
    const failing = async () => {
      throw new Error("account service down");
    };

    expect([...(await streamTalks({ name: "a", id: 1, administrator: true }, failing))].sort()).toEqual(["document-talk", "todo-talk"]);
    expect([...(await streamTalks({ name: "b", id: null, administrator: false }, sections))]).toEqual([]);
    expect([...(await streamTalks({ name: "c", id: 7, administrator: false }, failing))]).toEqual([]);
    expect([...(await streamTalks({ name: "d", id: 8, administrator: false }, sections))]).toEqual(["document-talk"]);
    expect(asked).toEqual(["8"]);
  });

  test("let a member's stream carry a talk only where a section opens it", () => {
    const words = [{ name: "document-talk", data: { document: "docs/a.md" } }, { name: "todo-talk", data: { id: 5 } }];

    expect(words.map((word) => roomStreamFilter(new Set(), talkWordsOf({ documents: { read: true, write: false } })).consoleEvent!(word))).toEqual([true, false]);
    expect(words.map((word) => roomStreamFilter(new Set()).consoleEvent!(word))).toEqual([false, false]);
  });
});
