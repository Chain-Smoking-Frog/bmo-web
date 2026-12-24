import { exactJson } from "../utils/exact-json";
import { agentOf, markedOf } from "../utils/archive";
import { EVENT_IDS, exactMessage, receiver, receiverCall } from "../utils/receiver";
import { askedNotice, consoleQuestion, job, jobCall, ownersWaitingQuestions, roomOfScope } from "../utils/job";
import { ringEach } from "../utils/push";
import { liveRounds, loopMark, LoopWatch, QuestionTies } from "../utils/question-tie";
import { questionHearer, roomHearers } from "../utils/room-hearers";

import type { Marked } from "#shared/text-marks";
import type { BotEvent, ExactMessageId } from "#shared/types";
import type { LiveRound, NoticeState } from "../utils/question-tie";
import { followUnitStream } from "../utils/unit-stream";

// The console's own ear on the receiver, held open for as long as this server runs. Every screen
// reads the receiver's stream to keep itself current; this reads the same stream to ring the
// devices when there is no screen open to read it at all.
//
// It stands on that one stream rather than on a path of its own: the receiver already says when an
// agent answered, and a second way of learning the same thing would be a second thing to keep true.
// What a job asks is bmo-job's to say, so its stream is followed beside it.

// bmo-job's events that may put a question to a person.
const QUESTION_KINDS: readonly string[] = ["question.created", "question.changed"];

// One message of a room where it is an agent's, and null for a person's or one the receiver does not hold: the agent
// the receiver named on the line when it kept it (docs/web.md, 「Whose a line is」), never the number it stands under.
async function agentMessage(chatId: number, messageId: ExactMessageId): Promise<{ agentName: string; senderName: string; said: Marked } | null> {
  try {
    const message = await exactMessage(chatId, messageId);

    const agentName = agentOf({ agentName: message.agentName ?? null });

    return agentName === undefined ? null : { agentName, senderName: message.senderName, said: markedOf(message) };
  } catch (error) {
    if ((error as { statusCode?: unknown }).statusCode === 404) return null;

    throw error;
  }
}

// The rounds under way now, none where the receiver's live board could not be read.
async function roundsNow(): Promise<LiveRound[]> {
  try {
    return liveRounds((await receiverCall(receiver().GET("/live"))).rounds);
  } catch (error) {
    console.error("push: the rounds under way could not be read:", error);

    return [];
  }
}

async function instructionState(instructionId: number): Promise<NoticeState> {
  try {
    return (await receiverCall(receiver().GET("/instructions/{instructionId}", { params: { path: { instructionId } } }))).state;
  } catch (error) {
    if ((error as { statusCode?: unknown }).statusCode === 404) return null;

    throw error;
  }
}

async function openedRound(room: number, round: string): Promise<number[] | null> {
  const { items } = await receiverCall(receiver().GET("/rounds/openings", { params: { query: { room, rounds: round } } }));

  return items.find((one) => one.round === round)?.instructions.map((one) => one.id) ?? null;
}

// A room's name as the room list gives it, and the owner's own room as the console names it.
async function roomTitle(chatId: number): Promise<string> {
  return await roomTitleOf(chatId);
}

function later(run: () => void, ms: number): () => void {
  const timer = setTimeout(run, ms);

  return () => clearTimeout(timer);
}

export default defineNitroPlugin((nitro) => {
  // One console rings, however many are up. Which one is decided beside this; a console that is
  // not the one says so once and does nothing else, so nobody wonders later why their own server
  // never rang.
  if (!ringsFromThisServer(import.meta.dev, process.env.BMO_PUSH_IN_DEV)) {
    console.log("push: a development console does not ring. Start it with BMO_PUSH_IN_DEV=1 to ring from here");

    return;
  }

  // Nothing is rung for what happened before this server started listening: the stream is read
  // from its first event on. A job's end rings nothing of its own: its report reaches the owner as
  // the chat agent's answer in their room, which rings as that room's message (docs/web.md,
  // 「Notifications」).
  const aborted = new AbortController();
  // Where the stream resumes from and which run of the receiver that number counts. The receiver's
  // ids start again from the first one every time it starts, so a cursor is only readable against
  // the run it was taken in.
  let lastId = 0;
  let run: string | null = null;

  // What any agent has just said in any room: both words the stream says of a room's message reach
  // the one ringer, which reads the message off the receiver and rings only an agent's, on the devices of the accounts
  // whose room list holds the room.
  const hearers = roomHearers();
  const loops = new LoopWatch();
  const ties = new QuestionTies({
    message: async (chatId, messageId) => {
      const { round, sentAt } = await exactMessage(chatId, messageId);

      return { round, sentAt };
    },
    instruction: instructionState,
    opened: openedRound,
    failed: (error) => console.error("push: could not tell whether a line is about a question:", error)
  });
  const rooms = new RoomRinger({
    base: useRuntimeConfig().app.baseURL,
    read: async (chatId, messageId) => {
      // Asked for as the line is heard, while the round it was said in is still under way.
      const board = roundsNow();
      const row = await agentMessage(chatId, messageId);
      const line = row === null ? null : firstLine(row.said);

      if (row === null || line === null) return null;

      // As it stood when the line was heard: the stream's next event waits for this reading.
      const whole = loops.whole(chatId, row.agentName);
      const rounds = board.then((all) => all.filter((round) => round.agent === row.agentName));

      return { sender: row.senderName, line, chatId, messageId, whole, rounds };
    },
    title: roomTitle,
    lookingAt: (chatId) => roomWatchers.lookingAt(chatId, Date.now()),
    lastLooked: (chatId) => roomWatchers.lastLooked(chatId, Date.now()),
    ties,
    ring: async (payloadFor, looking, chatId) =>
      (await ringEach("room", payloadFor, { looking, hears: async (user) => await hearers.hears(user, chatId) })).reached,
    now: Date.now,
    later,
    failed: (error) => console.error("push: could not ring for a room:", error)
  });

  const questions = new QuestionRinger({
    base: useRuntimeConfig().app.baseURL,
    read: async () => (await ownersWaitingQuestions()).map((question) => ({
      question: consoleQuestion(question),
      addressee: question.addresseeAccount ?? null,
      putAt: Math.max(question.createdAt, question.readdressedAt ?? 0),
      told: { room: roomOfScope(question.scope), notice: askedNotice(question.toldAs ?? null), createdAt: question.createdAt }
    })),
    item: async (todoId) => await jobCall(job().GET("/items/{itemId}", { params: { path: { itemId: todoId } } })),
    logins: async () => [...new Set((await devicesToRing({ kind: "question" })).map((device) => device.user))],
    hearer: questionHearer(),
    lookingAt: (room) => roomWatchers.lookingAt(room, Date.now()),
    ring: async (payloadFor, login, ttl) => (await ringEach("question", payloadFor, { hears: async (user) => user === login, ttl })).reached,
    ties,
    now: Date.now,
    later,
    failed: (error) => console.error("push: could not ring for a question:", error)
  });

  async function heard(event: BotEvent): Promise<void> {
    if (!mayRing(event.type) || event.type === "todo") {
      return;
    }

    await rooms.heard(event.chatId, event.messageId, event.at);
  }

  async function took(name: string, data: string): Promise<void> {
    if (name === "run") {
      const named = JSON.parse(data) as { run?: unknown };

      if (typeof named.run === "string") {
        // A run this cursor cannot be read against. Everything the new one has is new.
        if (run !== null && named.run !== run) {
          lastId = 0;
        }

        run = named.run;
      }

      return;
    }

    if (name !== "bot") {
      return;
    }

    let told: unknown;

    try {
      // The message an event names is read by its exact id (docs/web.md, 「A message's id」).
      told = exactJson(data, EVENT_IDS);
    } catch {
      return;
    }

    // A loop is of the present and carries no id, so it is heard before the cursor is looked at.
    const loop = loopMark(told);

    if (loop !== null) {
      loops.heard(loop);

      return;
    }

    const event = told as BotEvent;

    if (event.id <= lastId) {
      return;
    }

    lastId = event.id;

    try {
      await heard(event);
    } catch (error) {
      // A notification that could not be built or sent is not a reason to let go of the stream.
      console.error("push: could not ring for an event:", error);
    }
  }

  nitro.hooks.hook("close", () => {
    aborted.abort();
    rooms.stop();
    questions.stop();
  });

  void followUnitStream({
    signal: aborted.signal,
    asked: () => {
      const unit = unitAt("RECEIVER");

      if (unit === null) throw new Error("the receiver's address is not set");

      const from = `after=${lastId}${run === null ? "" : `&run=${encodeURIComponent(run)}`}`;

      return { url: `${unit.address}/events?${from}`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    opened: () => loops.clear(),
    heard: async (events) => {
      for (const event of events) await took(event.name, event.data);
    }
  });

  // Each reading holds every question waiting, so the stream opening again catches up with no cursor kept.
  void followUnitStream({
    signal: aborted.signal,
    asked: () => {
      const unit = unitAt("JOB");

      if (unit === null) throw new Error("bmo-job's address is not set");

      return { url: `${unit.address}/events?kinds=${QUESTION_KINDS.join(",")}`, headers: { ...unitHeaders(unit), accept: "text/event-stream" } };
    },
    opened: () => void questions.heard(),
    heard: (events) => {
      if (events.some((event) => QUESTION_KINDS.includes(event.name))) void questions.heard();
    }
  });
});
