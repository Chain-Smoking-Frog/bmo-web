import { mayRead } from "#shared/sections";
import { ROUND_ENDED } from "#shared/types";

import { SIDEBAR_COUNTS_WORD } from "./bundle-streams";
import { SENDERS_WORD } from "./console-events";
import { frameEvent } from "./sse-frames";
import { UnitFrameRooms, unitRoomReads } from "./unit-frame-rooms";
import { USAGE_WORD } from "./usage-news";

import type { SectionAccessMap } from "#shared/sections";
import type { BotEventType, ChatRound, ExactMessageId, LiveSnapshot, LoopWork, PresenceWho, RunProgress, RoundReceived, RoundSpeaker } from "#shared/types";
import type { SignedIn } from "./accounts";
import type { RelayFilter } from "./bot-relay";
import type { ConsoleEvent } from "./console-events";
import type { UnitRoomReads } from "./unit-frame-rooms";

// What the bot's stream carries to a user who reads only some rooms (docs/web.md, 「Access」): a
// message arriving, a round beginning and the way it ended, a room's registration removed, a room given another number,
// and who is writing and who is reachable (docs/web.md, 「Presence and typing」), in the rooms they read, and of the bot's
// picture the rounds going there and the message queued there. Each is written afresh with only what their room screen reads of
// it, so what a round is doing step by step, the verdicts, the work running anywhere, the queue, the
// console's own events but the deployment's word and everything of another room never reach them. A supervisor's loop
// carries the words of its work to them only in a room holding nobody but the supervisor and the person it serves. The
// word that the bot's run changed and the word that it is stopping pass as they are, since the reader counts by them.

interface RoomEvent {
  // Null for an event of the present, which no cursor counts.
  id: number | null;
  at: number;
  type: BotEventType;
  chatId: number;
  messageId: ExactMessageId | null;
  speaker?: RoundSpeaker;
  received?: RoundReceived;
  progress?: RunProgress;
  live?: LiveSnapshot;
  who?: PresenceWho;
  on?: boolean;
  lastsMs?: number | null;
  // A presence's state, or what a loop is doing.
  state?: string | null;
  lastSeenAt?: number | null;
  since?: number;
  movedAt?: number;
  here?: boolean;
  alone?: boolean;
  tokens?: number;
  work?: LoopWork;
  // The number a room that was given another one is under now.
  toRoomId?: number;
}

/** The rooms a reader reads, asked one at a time as each frame passes, so a set kept up to date while the stream is
 * open (`LiveRooms`) is read as it stands now. */
export type ReadRooms = Pick<ReadonlySet<number>, "has">;

const CARRIED: readonly BotEventType[] = ["message", "run-started", "run-progress", ...ROUND_ENDED, "room-removed", "room-cleared", "typing", "presence", "loop"];

/** The console's word that an account's rooms changed, which that account's open tabs alone hear, carrying the
 * account it is said for and nothing of the room (docs/web.md, the room screen's section on opening a room and
 * letting people in). */
export const ROOMS_WORD = "rooms";

/** Whether one of the console's own words is a login's own news, which goes to that account's tabs alone: a room it
 * read, named by its login, and a change of its rooms or what a live talk of its sounds, named by its account. Null
 * for every other word, which the stream's own filter judges. */
export function ownConsoleWord(signed: Pick<SignedIn, "id" | "name">): (said: ConsoleEvent) => boolean | null {
  return (said) => {
    const data = said.data as { user?: unknown; account?: unknown } | null;

    if (said.name === "room-read") return data?.user === signed.name;
    if (said.name === ROOMS_WORD || said.name === "live-voice") return signed.id !== null && data?.account === signed.id;

    return null;
  };
}

/** The relay's filter for a user who reads these rooms and hears the talk words `talks`. */
export function roomStreamFilter(rooms: ReadRooms, talks: ReadonlySet<string> = new Set()): RelayFilter {
  return {
    frame: (frame) => {
      const name = frameEvent(frame)?.name;

      return name === "run" || name === "stopping";
    },
    // The deployment's word carries nothing but that it moved, and the route it sends them to hands a member only
    // that a run is under way (docs/web.md, 「Deployment in the title bar」); the sidebar counts' word carries nothing
    // but that a count may have moved, and the route it sends them to reads their own (docs/web.md, 「Sidebar」).
    // The word that the accounts behind people's numbers moved carries nothing but that they did, and every
    // reader's pictures are read again on it (docs/web.md, 「Profile photos」). The word that a usage reading was stored
    // carries nothing either, and each reader's own figures are read again on it (docs/web.md, 「Usage in the title
    // bar」). A talk's word passes where the reader reads its section.
    consoleEvent: (event) => event.name === "deploy" || event.name === SIDEBAR_COUNTS_WORD || event.name === SENDERS_WORD || event.name === USAGE_WORD || talks.has(event.name),
    // bmo-job's and the agency's events are the deployment's running, which a member's stream carries none of.
    units: false,
    derived: () => (frame) => {
      const cut = roomFrame(frame, rooms);

      return cut === null ? [] : [cut];
    },
  };
}

/** The console's words that a document's or an item's talk moved, each by the console section its talk stands in, and
 * heard by whoever reads that section (docs/web.md, 「Access」). */
const TALK_WORDS: Readonly<Record<string, string>> = { "document-talk": "documents", "todo-talk": "live" };

/** The talk words a reader hears: every one where the reader passes every section, and otherwise those whose section
 * the reader's permission reads. */
export function talkWordsOf(access: SectionAccessMap | "every"): ReadonlySet<string> {
  return new Set(Object.entries(TALK_WORDS).filter(([, section]) => access === "every" || mayRead(access, section)).map(([word]) => word));
}

/**
 * The talk words a stream's reader hears: every one for the administrator, those of the sections the reader reads
 * otherwise, and none for a login with no user or one whose sections cannot be read, so no talk is heard on a
 * permission nobody granted.
 */
export async function streamTalks(signed: SignedIn, sections: (key: string) => Promise<SectionAccessMap>): Promise<ReadonlySet<string>> {
  if (signed.administrator) return talkWordsOf("every");
  if (signed.id === null) return talkWordsOf({});

  return talkWordsOf(await sections(String(signed.id)).catch(() => ({})));
}

/** Who an administrator's stream is for: his login, his account, and the talk words he hears. */
export interface StreamReader {
  id: number | null;
  name: string;
  talks: ReadonlySet<string>;
}

/** The relay's filter for the administrator, who reads these rooms (docs/web.md, 「Access」): the deployment's own
 * streams, bmo-job's, the agency's and the voice engine's, pass where a frame is of no room or of one of his, so the
 * queue and the slots pass and another room's item, question, job, round or background work does not, nor a frame whose
 * room cannot be told (`UnitFrameRooms`); every event of the bot's that names no room
 * or one of his passes, an event of another room is dropped, and the bot's picture is written again with the rounds,
 * the queue and the compactions of his rooms alone. Of the console's own words one naming an account or a login passes
 * only where it is his, and a document's or an item's talk only where he reads its section; the documents' translations are
 * of the deployment's documents, which are no account's, and pass. */
export function administratorStreamFilter(rooms: ReadRooms, reader: StreamReader, reads: UnitRoomReads = unitRoomReads()): RelayFilter {
  const unitRooms = new UnitFrameRooms(reads);

  return {
    frame: (frame) => {
      const event = frameEvent(frame);

      if (event === null || event.name === "live") return event === null;
      if (event.name !== "bot") return true;

      const data = parsed(event.data) as RoomEvent | null;

      return data !== null && data.type !== "live" && data.type !== "room-moved" && (!data.chatId || rooms.has(data.chatId));
    },
    consoleEvent: (event) => {
      const data = event.data as { account?: unknown; user?: unknown } | null;

      if (data?.account !== undefined && data.account !== reader.id) return false;
      if (data?.user !== undefined && data.user !== reader.name) return false;

      return !(event.name in TALK_WORDS) || reader.talks.has(event.name);
    },
    units: true,
    unitFrame: async (frame, signal) => {
      const room = await unitRooms.of(frame, signal);

      return room === "none" || (room !== "unknown" && rooms.has(room.room));
    },
    derived: () => (frame) => {
      const event = frameEvent(frame);

      if (event === null || (event.name !== "bot" && event.name !== "live")) return [];

      const data = parsed(event.data);

      if (data === null) return [];
      if (event.name === "live") return [`event: live\ndata: ${JSON.stringify(administratorsPicture(data as LiveSnapshot, rooms))}\n\n`];

      const bot = data as RoomEvent;

      if (bot.type === "room-moved") return [roomFrame(frame, rooms)].filter((cut) => cut !== null);
      if (bot.type !== "live" || bot.live === undefined) return [];

      const cut = { ...bot, live: administratorsPicture(bot.live, rooms) };

      return [`${cut.id === null ? "" : `id: ${cut.id}\n`}event: bot\ndata: ${JSON.stringify(cut)}\n\n`];
    }
  };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// The bot's picture as the administrator gets it: whole but for what stands in another room.
function administratorsPicture(picture: LiveSnapshot, rooms: ReadRooms): LiveSnapshot {
  return {
    ...picture,
    compacting: (picture.compacting ?? []).filter((one) => rooms.has(one.chatId)),
    rounds: (picture.rounds ?? []).filter((round) => rooms.has(round.chatId)),
    ...(picture.queued === undefined ? {} : { queued: picture.queued.filter((message) => rooms.has(message.chatId)) })
  };
}

// The receiver's events after which its room list reads differently.
const LISTED_ANEW: readonly BotEventType[] = ["message", "room-removed", "room-cleared"];

/** Whether a frame of the bot's says something the room list holds has changed. */
export function changesRoomList(frame: string): boolean {
  if (!LISTED_ANEW.some((type) => frame.includes(`"${type}"`))) return false;

  const event = frameEvent(frame);
  const data = event?.name === "bot" ? (parsed(event.data) as RoomEvent | null) : null;

  return data !== null && LISTED_ANEW.includes(data.type);
}

/** The room a frame of the bot's says was given another number, by the number it was under, or null for any other
 * frame. */
export function movedRoomOf(frame: string): number | null {
  if (!frame.includes('"room-moved"')) return null;

  const event = frameEvent(frame);
  const data = event?.name === "bot" ? (parsed(event.data) as RoomEvent | null) : null;

  return data?.type === "room-moved" ? data.chatId : null;
}

// A room given another number is told to whoever reads it under either number, since the rooms of an open stream may
// still be the ones read before the move. It names the old number alone: where the room is now is the console's own
// route to answer, which asks whether its reader reads it there (docs/web.md, 「A room given another number」).
function tellsMove(event: RoomEvent, rooms: ReadRooms): boolean {
  return event.type === "room-moved" && (rooms.has(event.chatId) || (event.toRoomId !== undefined && rooms.has(event.toRoomId)));
}

/** One whole frame of the bot's as these rooms' reader gets it, or null where they get nothing of it. */
export function roomFrame(frame: string, rooms: ReadRooms): string | null {
  const event = frameEvent(frame);

  if (event === null || (event.name !== "bot" && event.name !== "live")) return null;

  let data: unknown;

  try {
    data = JSON.parse(event.data);
  } catch {
    return null;
  }

  if (event.name === "live") return `event: live\ndata: ${JSON.stringify(roomPicture(data as LiveSnapshot, rooms))}\n\n`;

  const cut = roomEvent(data as RoomEvent, rooms);

  if (cut === null) return null;

  return `${cut.id === null ? "" : `id: ${cut.id}\n`}event: bot\ndata: ${JSON.stringify(cut)}\n\n`;
}

// A round's progress as a member reads it: where it stands and what it has counted, none of its steps.
function countedProgress(progress: RunProgress): RunProgress {
  return {
    phase: progress.phase === "tool" ? "thinking" : progress.phase,
    tool: null,
    thinkingTokens: progress.thinkingTokens,
    contextTokens: progress.contextTokens,
    cacheReadTokens: progress.cacheReadTokens,
    requestId: null,
    spent: progress.spent,
    writtenTokens: progress.writtenTokens,
    actions: [],
    droppedActions: 0,
    droppedContext: 0
  };
}

// A loop as a member reads it: the words of its work only where the receiver says the room is the person's own with
// the supervisor, and every other room none of them, the room's own work included.
function memberLoop(event: RoomEvent): Partial<RoomEvent> {
  return {
    on: event.on,
    since: event.since,
    movedAt: event.movedAt,
    here: event.here,
    ...(event.state === undefined ? {} : { state: event.state }),
    ...(event.tokens === undefined ? {} : { tokens: event.tokens }),
    ...(event.alone === true && event.work !== undefined ? { work: memberWork(event.work) } : {})
  };
}

function memberWork(work: LoopWork): LoopWork {
  return { said: work.said, tools: work.tools.map(({ name, text, state }) => ({ name, text, state })) };
}

function roomEvent(event: RoomEvent, rooms: ReadRooms): RoomEvent | null {
  const head = { id: event.id, at: event.at, type: event.type, chatId: event.chatId, messageId: event.messageId };

  if (event.type === "live") return event.live === undefined ? null : { ...head, live: roomPicture(event.live, rooms) };

  if (event.type === "room-moved") return tellsMove(event, rooms) ? head : null;
  if (!CARRIED.includes(event.type) || !rooms.has(event.chatId)) return null;

  return {
    ...head,
    ...(event.speaker === undefined ? {} : { speaker: event.speaker }),
    ...(event.type === "run-started" && event.received !== undefined ? { received: event.received } : {}),
    // A round's progress in a room the reader reads, so its live chip climbs for them as it does for the owner: its
    // phase and counts alone, never its steps — the tool, the actions, the thinking and what it said.
    ...(event.type === "run-progress" && event.progress !== undefined ? { progress: countedProgress(event.progress) } : {}),
    ...(event.type === "typing" ? { who: event.who, on: event.on, lastsMs: event.lastsMs ?? null } : {}),
    ...(event.type === "presence" ? { who: event.who, state: event.state ?? null, lastSeenAt: event.lastSeenAt ?? null } : {}),
    ...(event.type === "loop" ? memberLoop(event) : {}),
  };
}

function roomPicture(picture: LiveSnapshot, rooms: ReadRooms): LiveSnapshot {
  const rounds = (picture.rounds ?? []).filter((round) => rooms.has(round.chatId)).map((round): ChatRound => ({
    chatId: round.chatId,
    since: round.since,
    messages: round.messages,
    instructions: round.instructions,
    ...(round.messageId === undefined ? {} : { messageId: round.messageId }),
    ...(round.speaker === undefined ? {} : { speaker: round.speaker }),
  }));

  const queued = (picture.queued ?? []).filter((message) => rooms.has(message.chatId));

  return { at: picture.at, compacting: [], rounds, queued };
}
