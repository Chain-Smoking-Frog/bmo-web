import { EVENT_FIRST_RETRY_MS, EVENT_RETRY_MS, RESTART_GRACE_MS, STREAM_KEEPALIVE_MS, STREAM_SILENCE_MS } from "#shared/config";
import { LIVE_VOICE_PHASES } from "#shared/live-talk";
import { ACCOUNT_PRESENCE_EVENT, ROUND_ENDED } from "#shared/types";
import { otherAnswererOf, defaultAnswererName } from "./agents";
import { askWhetherLoginEnded } from "./login-end";
import { toUnixSeconds } from "bmo-ui/app/domain/time";
import { forgetPresent, heardAccountPresence, heardPresent } from "./presence";
import { TAB_OPENED } from "./room-removal";
import { appUrl } from "./urls";
import { agencyEvent, jobEvent, voiceEvent } from "./unit-events";

import type { LiveVoicePhase } from "#shared/live-talk";
import type { AccountPresenceEvent, BotEvent, BotEventType, ChatRound, ExactMessageId, Judgement, LiveSnapshot, LoopEvent, PresenceEvent, RunProgress, RoundReceived, RoundSpeaker, TypingEvent } from "#shared/types";
import type { InjectionKey, Ref } from "vue";

export interface RunState {
  messageId: ExactMessageId | null;
  startedAt: number;
  // What this round was handed. Null while the bot has said nothing of it, which is the only
  // honest answer: a count is never worked out from what else the screen happens to hold.
  received: RoundReceived | null;
  // What the round last said of itself: which phase it is in and what its stream has counted.
  // Null until the first word of it arrives, which is where every run begins.
  progress: RunProgress | null;
  // What the round counted before the picture it stands on now began: a later send of the same round, or a fresh
  // picture of it, counts from nothing again, and the round's live chip adds this to it so it never falls back while
  // the round goes on. Absent until a picture started over.
  carried?: CountedSoFar;
  // Who is answering, as the receiver named the round; absent where it named nobody. Whether it is the default answerer's
  // or another supervisor's is read off it as the round is shown (`otherAnswererOf`).
  speaker?: RoundSpeaker;
  // The step of the round's instruction pipeline the round is on, as its start told it: absent until the first starts,
  // and again once the pipeline has ended.
  step?: PipelineStep;
  // The message the round's ending said it sent, on a round standing through its ending: the answer its block gives
  // its place to (docs/web.md, 「Room screen」). Absent on a round still going and on one that
  // ended any other way.
  answer?: ExactMessageId;
}

// A round of the instruction pipeline as the running line reads it, from the event that tells it starting (the
// receiver's docs/instruction.md, 「The round log」; docs/receiver.md, 「The event stream」): its place from 1 among the
// rounds of its sort and how many there are, its name — `message`, `arrived` or the stage's — and what it carries:
// `message` for the message round, which carries the room's words, `system` for a system instruction, a stage or the
// check of the words that arrived meanwhile (docs/bmo-window.md, 「A message and an instruction」).
export interface PipelineStep {
  number: number;
  count: number;
  question: string;
  input: StepInput;
}

export type StepInput = "message" | "system";

export interface RoomRun {
  // The rounds going in the room, one to a speaker, in the order they began.
  runs: Readonly<Ref<RunState[]>>;
  // The rounds working in the room right now: `runs` without those that have ended and stand their block while the
  // room reads their answer, so a screen that shows only what a round is at can leave the ended ones out.
  running: Readonly<Ref<RunState[]>>;
  // Whether the record stands what the bot last said: true once this tab's stream has carried the bot's picture,
  // false while it opens or replays and false again while it is gone. A screen that shows only what a round is at
  // right now shows nothing while this is false, so a line from before a break or a reload never stands again.
  current: Readonly<Ref<boolean>>;
  // Why the last run left no message. A run that answered says nothing: its answer is the answer.
  outcome: Ref<RoomOutcome | null>;
}

// Why a round ended with nothing to read: the key of the reason, and whose round it was where it was not the default
// answerer's. Absent for the default answerer, as on the round itself.
export interface RoomOutcome {
  key: string;
  speaker?: RoundSpeaker;
}

export interface RoomRunHandlers {
  // A judgement the bot has just recorded, before the archive page carrying it is asked for.
  onJudgement: (judgement: Judgement) => void;
  // The run ended, one way or another; whatever it produced is in the archive now. What it answers
  // with is the read that brings that in, and the block waits on it before giving its place up.
  onSettled: () => void | Promise<void>;
  // Whether the answer a round sent stands in the room's feed. A round that ended by sending its answer stands its
  // block until this holds, rather than only until the ending's read is in; without it, that read is the end.
  answered?: (run: RunState) => boolean;
}

// How long the wait between tries may grow to. The bot is on this same machine and a try costs
// one cheap local request, so the ceiling is low: what it buys is how long a screen can sit
// behind a bot that has already come back, since until the stream is open again nothing is
// pushed and the screen is reading on its own slower clock.
const RETRY_CAP_MS = 15_000;

// How long the try after this many drops in a row waits. The first comes at once, near enough —
// a restart is over in a second or two, and a break the owner never needed to see is what a
// longer first wait shows them. Each try after it waits a step longer than the one before, up to
// the ceiling, so a bot that stays down is not asked in a flood.
export function retryDelay(attempts: number): number {
  if (attempts <= 1) {
    return EVENT_FIRST_RETRY_MS;
  }

  return Math.min(EVENT_RETRY_MS * (attempts - 1), RETRY_CAP_MS);
}

// How long a read waits before it goes. A stream that comes back hands over everything that
// happened while it was down at once, and a busy room says several things in a breath; the wait
// makes one read of a burst instead of one read for each thing in it.
const SETTLE_MS = 500;
// How long a frame lasts where the page has no frames to wait on.
const FRAME_MS = 16;

// The ways a round ends, which the server reading a listener's presence counts the same way.
export { ROUND_ENDED };

// What the one stream says of itself. Connected is the bot being on the other end of it, which
// is a stricter thing than an open socket: false before the first stream has carried the bot's
// own word as well as after one drops. Dropped is the other fact, and it is what the screen says
// out loud — the moment before the first stream has spoken is not a loss, and nothing is said
// about it. Restarting is the break the bot announced before it went: while it lasts the screen
// says the bot is coming back rather than that it is lost, and dropped stays false.
export interface BotStream {
  connected: Readonly<Ref<boolean>>;
  dropped: Readonly<Ref<boolean>>;
  restarting: Readonly<Ref<boolean>>;
}

interface StreamState {
  connected: Ref<boolean>;
  dropped: Ref<boolean>;
  restarting: Ref<boolean>;
  // Whether the record stands what the bot last said: true once this stream has carried the bot's own picture,
  // false while it is still opening or replaying what came before the tab, and false again the moment it goes.
  // `connected` turns true at the run's name, before the replay and the picture have come, so a screen that shows
  // only what is happening now cannot read that one; this is what it reads.
  current: Ref<boolean>;
  // How many times the stream has opened again after a drop. The first open is the page load,
  // which has read everything it shows already; every one after it stands for a gap.
  reopens: Ref<number>;
}

// One stream for the whole tab, opened for the first screen that asks and closed when the last
// of them goes. Every screen reads the same connection: a browser holds only a handful open to
// one origin, and each of these is a second one held from this app to the bot besides.
const listeners = new Set<(event: BotEvent) => void>();
// The console's own words that carry nothing but that something moved: the deployment, the testbed's queue, a
// sidebar count, the reader's own rooms, which the server says to that account's tabs alone, the accounts
// behind people's numbers, which every tab hears because every face may have moved with them, and remaining usage,
// which every tab hears and reads for its own reader.
const CONSOLE_WORDS = ["deploy", "testbed", "sidebar-counts", "rooms", "senders", "usage"] as const;

type ConsoleWord = (typeof CONSOLE_WORDS)[number];

// What hears each of those words, and that the stream opened.
const wordListeners = new Map<ConsoleWord, Set<() => void>>(CONSOLE_WORDS.map((word) => [word, new Set()]));

function hearWord(word: ConsoleWord): void {
  for (const listener of wordListeners.get(word) ?? []) {
    listener();
  }
}

// How many screens hold the stream, bot news and the console's words alike.
function holders(): number {
  return [...wordListeners.values()].reduce((sum, heard) => sum + heard.size, listeners.size);
}

let source: EventSource | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let attempts = 0;
// Where the stream resumes from, and which run of the bot that number counts. The pair outlives
// a drop, so what came while the stream was down arrives once the next one opens rather than
// being lost. The bot's ids start again from the first one every time it starts, so a cursor
// held across a restart points at a place in a run that has ended: the bot names its run in the
// stream's first frame, and a name that is not the one this cursor was taken against drops the
// cursor. Without that the ids of the new run all read as already seen and every one of them is
// thrown away — a stream that is connected and carrying nothing, which no clock would cover
// because no screen would know it had gone deaf.
let lastId = 0;
let run: string | null = null;
// The same pair for bmo-job's stream, which the relay carries beside the receiver's: its numbers count its own
// run, so they are kept apart from the receiver's. The agency numbers its events by nothing and keeps no cursor.
let jobLastId = 0;
let jobRun: string | null = null;
// Whether a stream has been open at all, which is what tells a first open from a reopen.
let opened = false;
// Whether the bot said it was stopping before the stream went, and the clock after which a
// restart that has not spoken reads as a break after all.
let stopAnnounced = false;
let grace: ReturnType<typeof setTimeout> | null = null;
let state: StreamState | null = null;
// Whether anything at all has come on the stream since the silence watch last looked, and how many
// of its looks in a row found nothing. The app this page reads writes a keepalive every few
// seconds whatever the bot is doing, so a stream that stays quiet through several of them is a
// connection that died without closing — a laptop waking, a phone changing networks — which the
// browser would otherwise hold open, connected and deaf, for minutes.
let heard = false;
let quietLooks = 0;
let silence: ReturnType<typeof setInterval> | null = null;
const SILENT_LOOKS = STREAM_SILENCE_MS / STREAM_KEEPALIVE_MS;

// What every room is doing right now, kept for the tab rather than for the screen showing one
// room (docs/web.md, 「Room screen」). A room's screen is taken down the moment another room is
// opened, and the bot says a round began once: a screen built afresh on coming back would have
// nothing to read the round off until the bot's next picture. This record is moved by every notice
// and picture whichever room is on screen, so a room's screen opens onto its rounds as they stand.
// The record itself moves from the stream's first event, whether or not any screen has asked for it
// yet; what a screen reads is a ref over it, made the first time one asks.
let roundsNow: ReadonlyMap<number, RunState[]> = new Map();
// The rounds the stream said were over, which the bot's picture may still hold (`stepEndedRounds`).
let endedNow: ReadonlyMap<string, RoundEnding> = new Map();
// The rounds and endings of the events the stream replays from before the tab opened, held apart from the screens'
// record so the picture that follows the replay does not stand a round the stream has already closed.
let replayedRounds: ReadonlyMap<number, RunState[]> = new Map();
let replayedEnded: ReadonlyMap<string, RoundEnding> = new Map();
// The record as the screens were last handed it (docs/web.md, 「What the stream costs a tab」). A round's progress
// reaches them at most once a frame, however many pictures came in it; a round beginning, ending or moving on
// reaches them at once, with whatever progress came before it.
let published: ReadonlyMap<number, RunState[]> = roundsNow;
let publishing: (() => void) | null = null;
// Every room's rounds, for a screen that shows them all.
let allRoomRoundsHeld: Ref<ReadonlyMap<number, RunState[]>> | null = null;
// The record for a screen that reads which rounds stand and not what they are doing: handed a new record only when a
// round begins, ends or changes anything but its progress, so a picture of progress draws none of it again.
let standsShapeHeld: Ref<ReadonlyMap<number, RunState[]>> | null = null;
let standsShapeForm = "";
// One room's rounds, for the screen of that room, which an event of another room leaves alone.
const roomRunsHeld = new Map<number, Ref<RunState[]>>();
const NO_RUNS: RunState[] = [];
// The bot's last picture of what is running, for the same reason.
let pictured: LiveSnapshot | null = null;
// Whether the record has heard the bot's picture since the stream opened: until then it holds no round because it has
// not been told, not because none runs. A screen reads it through a ref made the first time one asks.
let picturedHeld: Ref<boolean> | null = null;

function roundsPictured(): Ref<boolean> {
  picturedHeld ??= ref(pictured !== null);

  return picturedHeld;
}

function setPictured(next: LiveSnapshot | null): void {
  pictured = next;

  if (picturedHeld !== null) {
    picturedHeld.value = next !== null;
  }
}

function allRoomRounds(): Ref<ReadonlyMap<number, RunState[]>> {
  allRoomRoundsHeld ??= shallowRef<ReadonlyMap<number, RunState[]>>(published);

  return allRoomRoundsHeld;
}

// The record's rounds with their progress and what it carried left out: what a screen reading which rounds stand compares.
function shapeOf(rooms: ReadonlyMap<number, RunState[]>): string {
  return JSON.stringify([...rooms].map(([chatId, runs]) => [chatId, runs.map(({ progress: _progress, carried: _carried, ...standing }) => standing)]));
}

function standsShape(): Ref<ReadonlyMap<number, RunState[]>> {
  if (standsShapeHeld === null) {
    standsShapeHeld = shallowRef<ReadonlyMap<number, RunState[]>>(published);
    standsShapeForm = shapeOf(published);
  }

  return standsShapeHeld;
}

function roomRuns(chatId: number): Ref<RunState[]> {
  let held = roomRunsHeld.get(chatId);

  if (held === undefined) {
    held = shallowRef<RunState[]>(published.get(chatId) ?? NO_RUNS);
    roomRunsHeld.set(chatId, held);
  }

  return held;
}

// The record handed to the screens as it stands now, each ref moving only where what it holds changed.
function publish(): void {
  publishing?.();
  publishing = null;

  if (published === roundsNow) return;

  published = roundsNow;

  if (allRoomRoundsHeld !== null) {
    allRoomRoundsHeld.value = published;
  }

  if (standsShapeHeld !== null) {
    const form = shapeOf(published);

    if (form !== standsShapeForm) {
      standsShapeForm = form;
      standsShapeHeld.value = published;
    }
  }

  for (const [chatId, held] of roomRunsHeld) {
    const runs = published.get(chatId) ?? NO_RUNS;

    if (held.value !== runs) {
      held.value = runs;
    }
  }
}

// The record handed to the screens on the next frame, once however many pictures come before it. A tab the browser
// is not drawing runs no frame, so it hands nothing until it is looked at again.
function publishSoon(): void {
  if (publishing !== null) return;

  if (typeof requestAnimationFrame === "function") {
    const frame = requestAnimationFrame(publish);

    publishing = () => cancelAnimationFrame(frame);
  } else {
    const clock = setTimeout(publish, FRAME_MS);

    publishing = () => clearTimeout(clock);
  }
}

// A round's progress waits for the next frame; anything else about the rounds is handed at once.
function setRounds(next: ReadonlyMap<number, RunState[]>, progressOnly = false): void {
  roundsNow = next;

  if (progressOnly) {
    publishSoon();
  } else {
    publish();
  }
}

// One event to every screen, and then to the tab's own record. The record moves last so a screen
// hearing a round end still finds the round as it stood, which is the block it keeps standing.
function hand(event: BotEvent): void {
  for (const listener of listeners) {
    listener(event);
  }

  const ended = replayedEnded.size === 0 ? endedNow : new Map([...replayedEnded, ...endedNow]);

  const next = stepRoomRounds(roundsNow, event, ended);

  endedNow = stepEndedRounds(ended, event, roundsNow);

  if (next !== roundsNow) {
    setRounds(next, event.type === "run-progress");
  }

  if (event.type === "live" && event.live !== undefined) {
    setPictured(event.live);
    // The bot's picture has come on this stream: what the record says of the rounds is what the bot
    // last said of them. Only a live frame says so — a replayed event is no one's current word.
    streamState().current.value = true;
  }
}

function clearReplayed(): void {
  replayedRounds = new Map();
  replayedEnded = new Map();
}

// A numbered event the stream replayed from before the tab opened moves no screen and starts and ends no round:
// what it says is already in what the tab read (docs/web.md, 「Room screen」). Only its round's ending is kept, so
// the live picture that follows the replay does not stand that round again.
function replayRound(event: BotEvent): void {
  const next = stepRoomRounds(replayedRounds, event, replayedEnded);

  replayedEnded = stepEndedRounds(replayedEnded, event, replayedRounds);
  replayedRounds = next;
}

// The state is made on first use rather than where it stands: the module is read by the tests
// too, and there is no Vue there to make a ref with.
function streamState(): StreamState {
  state ??= { connected: ref(false), dropped: ref(false), restarting: ref(false), current: ref(false), reopens: ref(0) };

  return state;
}

function endRestart(): void {
  stopAnnounced = false;

  if (grace !== null) {
    clearTimeout(grace);
    grace = null;
  }

  streamState().restarting.value = false;
}

// A frame's data read as the object it carries, or null where it carries none.
function fieldsOf(data: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(data);

    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function open(): void {
  const stream = streamState();

  const asked =
    `?after=${lastId}${run === null ? "" : `&run=${encodeURIComponent(run)}`}` +
    `&jobAfter=${jobLastId}${jobRun === null ? "" : `&jobRun=${encodeURIComponent(jobRun)}`}`;

  source = new EventSource(`${appUrl("/api/events")}${asked}`);
  heard = false;
  quietLooks = 0;
  silence ??= setInterval(look, STREAM_KEEPALIVE_MS);

  source.addEventListener("run", (message) => {
    heard = true;

    let named: { run?: unknown };

    try {
      named = JSON.parse((message as MessageEvent<string>).data) as { run?: unknown };
    } catch {
      return;
    }

    if (typeof named.run !== "string") {
      return;
    }

    // A run this cursor cannot be read against. Everything the new one has is new.
    if (run !== null && named.run !== run) {
      lastId = 0;
    }

    run = named.run;
    // Who writes and who is here stand as this stream hands them after its replay, whatever was held before.
    forgetPresent();
    clearReplayed();

    // The bot spoke, so this is a connection and not merely an open socket. The app answers a
    // request for the stream whether or not the bot is behind it — it opens, relays nothing and
    // closes — so an open on its own says only that this app is up. Counting one of those as a
    // connection would reset the backoff on every attempt and make every failed try look like a
    // stream come back, which costs every screen a full read for nothing.
    attempts = 0;
    stream.connected.value = true;
    stream.dropped.value = false;
    // The run's name is the first word of this stream: what the bot last said of its rounds has not
    // been carried yet, and until the picture that follows it the record is no one's current word.
    stream.current.value = false;
    endRestart();

    if (opened) {
      stream.reopens.value += 1;
    }

    opened = true;
  });

  // The picture as it stands the moment this stream opened. The bot's own events say what
  // changed, and a screen that was not there for the change — one that opened in the middle of a
  // round, or whose stream was down long enough for that change to fall out of the bot's ring —
  // has nothing to read the round off. It carries no id and never moves the cursor: the cursor
  // counts the bot's numbered events, and this frame is not one of them. What it does carry is
  // handed to the same listeners the live event goes to, so every screen reads the picture in
  // one place rather than growing a second reader for it.
  source.addEventListener("live", (message) => {
    heard = true;

    let live: LiveSnapshot;

    try {
      live = JSON.parse((message as MessageEvent<string>).data) as LiveSnapshot;
    } catch {
      return;
    }

    hand({ id: 0, at: live.at, type: "live", chatId: 0, messageId: null, live });
  });

  source.addEventListener("bot", (message) => {
    heard = true;

    let event: BotEvent | TypingEvent | PresenceEvent | LoopEvent;

    try {
      event = JSON.parse((message as MessageEvent<string>).data) as BotEvent | TypingEvent | PresenceEvent | LoopEvent;
    } catch {
      return;
    }

    // An event of the present carries no id: it moves no cursor and is held apart from the numbered events.
    if (event.type === "typing" || event.type === "presence" || event.type === "loop") {
      heardPresent(event as TypingEvent | PresenceEvent | LoopEvent);

      return;
    }

    if (event.id <= lastId) {
      return;
    }

    lastId = event.id;

    if (toUnixSeconds(event.at) < TAB_OPENED) {
      replayRound(event);

      return;
    }

    hand(event);
  });

  // The presence of a person of the reader's company, handed by account with no room and no id, for the screens that show
  // a person outside a room (docs/web.md, 「Presence and typing」).
  source.addEventListener(ACCOUNT_PRESENCE_EVENT, (message) => {
    heard = true;

    try {
      heardAccountPresence(JSON.parse((message as MessageEvent<string>).data) as AccountPresenceEvent);
    } catch {
      // A frame that does not read is passed over, as every frame of the stream is.
    }
  });

  // bmo-job's run, named first on its stream as the receiver's is. A run its cursor cannot be read against
  // drops the cursor, and everything that run has is new.
  source.addEventListener("job-run", (message) => {
    heard = true;

    const named = fieldsOf((message as MessageEvent<string>).data)?.run;

    if (typeof named !== "string") {
      return;
    }

    if (jobRun !== null && named !== jobRun) {
      jobLastId = 0;
    }

    jobRun = named;
  });

  // One of bmo-job's events, read as the console's: the TODO moving, a work order, an item's talk.
  source.addEventListener("job", (message) => {
    heard = true;

    const fields = fieldsOf((message as MessageEvent<string>).data);
    const event = fields === null ? null : jobEvent(fields);
    const id = typeof fields?.id === "number" ? fields.id : null;

    if (id === null || id <= jobLastId) {
      return;
    }

    jobLastId = id;

    if (event !== null) {
      hand(event);
    }
  });

  // One of the voice engine's briefings taken in, ended, or naming its line, which no cursor counts.
  source.addEventListener("voice", (message) => {
    heard = true;

    const fields = fieldsOf((message as MessageEvent<string>).data);
    const event = fields === null ? null : voiceEvent(fields);

    if (event !== null) {
      hand(event);
    }
  });

  // One of the agency's runs going out or ending, which no cursor counts.
  source.addEventListener("agency", (message) => {
    heard = true;

    const fields = fieldsOf((message as MessageEvent<string>).data);
    const event = fields === null ? null : agencyEvent(fields);

    if (event !== null) {
      hand(event);
    }
  });

  // The stream has opened. What the deployment did and how the testbed's queue moved while it was closed was
  // never said on it, and the stream that opens after bmo-web's own restart is the first to hear of either
  // (docs/web.md, 「Deployment in the title bar」 and the TODO panel's section).
  source.addEventListener("open", () => {
    for (const word of CONSOLE_WORDS) {
      hearWord(word);
    }
  });

  // The console's word that the account read a room, in this tab or another. It is this app's own, so no cursor
  // counts it.
  source.addEventListener("room-read", (message) => {
    heard = true;

    const chatId = fieldsOf((message as MessageEvent<string>).data)?.chatId;

    if (typeof chatId === "number") {
      hand({ id: 0, at: Math.floor(Date.now() / 1000), type: "room-read", chatId, messageId: null });
    }
  });

  // The console's word of what another device of the account is sounding in a live talk. It is this app's own, so no
  // cursor counts it.
  source.addEventListener("live-voice", (message) => {
    heard = true;

    const { chatId, briefingId, phase } = fieldsOf((message as MessageEvent<string>).data) ?? {};

    if (typeof chatId === "number" && typeof briefingId === "number" && LIVE_VOICE_PHASES.includes(phase as LiveVoicePhase)) {
      hand({ id: 0, at: Math.floor(Date.now() / 1000), type: "live-voice", chatId, messageId: null, briefingId, phase: phase as LiveVoicePhase });
    }
  });

  // The console's word that a document's talk moved: the owner's words written, or the chat agent's round ended.
  // It is this app's own, so no cursor counts it.
  source.addEventListener("document-talk", (message) => {
    heard = true;

    const document = fieldsOf((message as MessageEvent<string>).data)?.document;

    if (typeof document === "string") {
      hand({ id: 0, at: Math.floor(Date.now() / 1000), type: "document-talk", chatId: 0, messageId: null, document });
    }
  });

  // The console's word that an item's talk moved: the owner's words written, or the chat agent's round ended. It is
  // this app's own, so no cursor counts it.
  source.addEventListener("todo-talk", (message) => {
    heard = true;

    const todoId = fieldsOf((message as MessageEvent<string>).data)?.todoId;

    if (typeof todoId === "number") {
      hand({ id: 0, at: Math.floor(Date.now() / 1000), type: "todo-talk", chatId: 0, messageId: null, todoId });
    }
  });

  // The console's word that a document's translation moved, the translator's own handed on. It is this app's own,
  // so no cursor counts it.
  source.addEventListener("document-translation", (message) => {
    heard = true;

    const document = fieldsOf((message as MessageEvent<string>).data)?.document;

    if (typeof document === "string") {
      hand({ id: 0, at: Math.floor(Date.now() / 1000), type: "document-translation", chatId: 0, messageId: null, document });
    }
  });

  // The console's words that the deployment moved, that the testbed's queue changed and that a sidebar count may have
  // moved. They carry nothing; a listener reads again.
  for (const word of CONSOLE_WORDS) {
    source.addEventListener(word, () => {
      heard = true;
      hearWord(word);
    });
  }


  // The bot is stopping on purpose and the stream is about to end. Nothing changes on the screen
  // yet: what this decides is how the end reads when it comes.
  source.addEventListener("stopping", () => {
    heard = true;
    stopAnnounced = true;
  });

  // The app's own word that the stream is still there. It carries nothing else.
  source.addEventListener("keep", () => {
    heard = true;
  });

  // The browser reopens on its own with the address it was given, which no longer says where
  // to resume from, so the stream is closed here and opened again with a new one.
  source.addEventListener("error", lost);
}

// One look of the silence watch. Between a drop and the next try nothing is expected, so only an
// open stream is looked at; one quiet through too many looks in a row is lost the way a stream
// the browser reported broken is, and says so on the console, since nothing else would.
function look(): void {
  if (source === null) {
    return;
  }

  if (heard) {
    heard = false;
    quietLooks = 0;

    return;
  }

  quietLooks += 1;

  if (quietLooks >= SILENT_LOOKS) {
    console.warn(`bot stream: nothing heard for ${STREAM_SILENCE_MS / 1000}s, so it is taken for lost and opened again`);
    lost();
  }
}

// The stream is gone, whether the browser said so or it went quiet. It is let go of and a new one
// is tried after the wait this many drops in a row has earned. A browser says nothing of why a
// stream broke, so the tab asks whether its login still stands: a stream refused for the login takes
// the tab to the login screen, which closes it, rather than being tried again on the clock.
function lost(): void {
  const stream = streamState();

  void askWhetherLoginEnded();

  heard = false;
  quietLooks = 0;
  stream.connected.value = false;
  // The stream is gone: whatever the record still holds, nothing says the bot is still saying it.
  stream.current.value = false;

  if (stopAnnounced) {
    // A restart the bot announced: the screen says so, and says it only for as long as a
    // restart can take. The clock is started once, by the first break after the word, so the
    // tries that fail while the bot is still down do not keep pushing it back.
    stream.restarting.value = true;
    stream.dropped.value = false;
    grace ??= setTimeout(() => {
      grace = null;
      stopAnnounced = false;
      stream.restarting.value = false;
      stream.dropped.value = true;
    }, RESTART_GRACE_MS);
  } else {
    // A stream that never spoke has lost nothing, so a failed first open is said nowhere.
    stream.dropped.value = opened;
  }

  source?.close();
  source = null;
  attempts += 1;
  retry = setTimeout(open, retryDelay(attempts));
}

// Nobody is left to hear it. The next screen to ask opens a stream of its own, and that one is
// a first open rather than a reopen: it brings nothing back to anybody who was listening.
function close(): void {
  const stream = streamState();

  source?.close();
  source = null;

  if (silence !== null) {
    clearInterval(silence);
    silence = null;
  }

  if (retry !== null) {
    clearTimeout(retry);
    retry = null;
  }

  attempts = 0;
  opened = false;
  endRestart();
  stream.connected.value = false;
  stream.dropped.value = false;
  stream.current.value = false;

  // Nothing moves the record while no stream is open, so it is let go of, the endings it kept with it; the next
  // stream opens with the bot's picture, which stands it again.
  setRounds(new Map());
  endedNow = new Map();
  clearReplayed();
  setPictured(null);
  forgetPresent();
}

// The bot's live stream. It carries the session cookie on its own, and it reopens itself
// after a drop, asking only for what came after the last event it saw. Whether the bot is
// there at all is the health route's answer, not this one's: a stream that opened proves
// only that this app answered.
export function useBotEvents(onEvent: (event: BotEvent) => void): BotStream {
  if (import.meta.server) {
    // Nothing is held open while the page is drawn on the server, and a stream that has never
    // opened is neither connected nor lost.
    return { connected: ref(false), dropped: ref(false), restarting: ref(false) };
  }

  const stream = streamState();

  onMounted(() => {
    listeners.add(onEvent);

    if (holders() === 1) {
      open();
    }
  });

  onScopeDispose(() => {
    listeners.delete(onEvent);

    if (holders() === 0) {
      close();
    }
  });

  return { connected: readonly(stream.connected), dropped: readonly(stream.dropped), restarting: readonly(stream.restarting) };
}

// Why a screen would read again: the bot said something, the stream came back after a drop, or
// the screen's own clock came round.
export type RefreshCause = "event" | "reopen" | "clock";

export interface RefreshQuestion {
  cause: RefreshCause;
  // What arrived, on an event's own arrival; null for the other two causes.
  type: BotEventType | null;
  // The news this screen reads back on.
  on: readonly BotEventType[];
  connected: boolean;
  busy: boolean;
}

// Whether that cause makes this screen read. The news is read as it arrives; a stream that has
// come back reads everything back once, since nothing that moved while it was down was ever
// announced; and the clock is what the screen falls back to for exactly as long as the stream
// is down. A screen that is busy — a row in the air, an order on its way, a change of its own
// not yet answered — reads on none of them, because what the hand is holding is not written over.
export function shouldRefresh(question: RefreshQuestion): boolean {
  if (question.busy) {
    return false;
  }

  if (question.cause === "event") {
    return question.type !== null && question.on.includes(question.type);
  }

  return question.cause === "reopen" || !question.connected;
}

export interface LiveRefreshOptions {
  // The bot's news this screen reads back on.
  on: readonly BotEventType[];
  // Which of those events are this screen's at all. A screen that stands for one room takes
  // only that room's news.
  where?: (event: BotEvent) => boolean;
  // Screens whose source has no complete event feed can name a fallback interval. Omitting it
  // leaves the screen on the stream alone, with one catch-up read whenever the stream reopens.
  everyMs?: number;
  // Whether the screen is holding something a read must not walk over.
  busy?: () => boolean;
}

// A screen that keeps up with the bot. What it shows is read again when the bot says the thing
// it shows has moved, once more whenever the stream comes back from a drop, and, where one was
// explicitly requested, on its own clock while the stream is down.
export function useLiveRefresh(run: (cause: RefreshCause, events: readonly BotEvent[]) => void, options: LiveRefreshOptions): void {
  if (import.meta.server) {
    return;
  }

  const stream = streamState();
  const busy = computed<boolean>(() => options.busy?.() ?? false);

  let waiting: ReturnType<typeof setTimeout> | null = null;
  // A read the screen was too busy for. It is not dropped — nothing else would ask for it — so
  // it is taken up the moment the hand lets go.
  let owed = false;
  // Why the next read is made, and every piece of news that arrived for it, in order. The wider cause stays: news
  // following a reopen or a clock round does not narrow it, since what those missed was never announced.
  let why: RefreshCause | null = null;
  let news: BotEvent[] = [];

  function collect(cause: RefreshCause, event: BotEvent | null): void {
    if (why === null || cause !== "event") {
      why = cause;
    }

    if (event !== null) {
      news.push(event);
    }
  }

  function schedule(): void {
    owed = false;

    if (waiting !== null) {
      return;
    }

    waiting = setTimeout(() => {
      waiting = null;

      if (busy.value) {
        owed = true;

        return;
      }

      const cause = why!;
      const events = news;

      owed = false;
      why = null;
      news = [];
      run(cause, events);
    }, SETTLE_MS);
  }

  function ask(cause: RefreshCause, type: BotEventType | null, event: BotEvent | null = null): void {
    const question: RefreshQuestion = {
      cause,
      type,
      on: options.on,
      connected: stream.connected.value,
      busy: busy.value
    };

    if (shouldRefresh(question)) {
      collect(cause, event);
      schedule();

      return;
    }

    if (busy.value && shouldRefresh({ ...question, busy: false })) {
      collect(cause, event);
      owed = true;
    }
  }

  useBotEvents((event) => {
    if (options.where !== undefined && !options.where(event)) {
      return;
    }

    ask("event", event.type, event);
  });

  watch(stream.reopens, () => ask("reopen", null));

  watch(busy, (held) => {
    if (!held && owed) {
      schedule();
    }
  });

  const clock = options.everyMs === undefined
    ? null
    : setInterval(() => ask("clock", null), options.everyMs);

  onScopeDispose(() => {
    if (clock !== null) {
      clearInterval(clock);
    }

    if (waiting !== null) {
      clearTimeout(waiting);
    }
  });
}

export interface ReadFailureOptions {
  // Whether the screen's last read failed.
  failed: () => boolean;
  // Whether a read of the screen's is on its way now.
  reading: () => boolean;
  // Reads what the screen shows again.
  reread: () => void;
}

export interface ReadFailure {
  // A failure the screen says, with its reason: one met while the bot was not restarting, or one
  // the first read after the bot came back met again.
  shown: Readonly<Ref<boolean>>;
  // A failure met while the bot restarts. The screen keeps what it last read and says only that
  // it is reconnecting, until the read the bot's return brings has settled.
  reconnecting: Readonly<Ref<boolean>>;
  // Whether a screen this one stands inside already says it is reconnecting, so the line is said
  // once for the whole screen rather than once for every part of it that reads.
  saidAround: Readonly<Ref<boolean>>;
}

const READ_FAILURE: InjectionKey<ReadFailure> = Symbol("read-failure");

// How a screen's read failure reads. A deployment takes the bot and this app down for seconds, and
// a read that lands in them failed only because the restart the bot announced is going on: that
// is not news, and the read after the stream comes back answers it without a press.
export function useReadFailure(options: ReadFailureOptions): ReadFailure {
  const stream = useBotEvents(() => undefined);
  const around = inject(READ_FAILURE, null);
  const failed = computed<boolean>(() => options.failed());
  // The read the bot's return brought, not yet settled.
  const awaiting = ref(false);

  watch(stream.restarting, (restarting, before) => {
    // A restart ends on the new run naming itself, or on its wait running out with nobody back,
    // which is a break after all and says the failure as it stands.
    if (restarting || !before || !stream.connected.value || !failed.value) {
      return;
    }

    awaiting.value = true;

    if (!options.reading()) {
      options.reread();
    }

    // A screen that started no read has nothing to wait for.
    void nextTick(() => {
      if (!options.reading()) {
        awaiting.value = false;
      }
    });
  });

  watch(() => options.reading(), (reading, before) => {
    if (before && !reading) {
      awaiting.value = false;
    }
  });

  const reconnecting = computed<boolean>(() => failed.value && (stream.restarting.value || awaiting.value));
  const shown = computed<boolean>(() => failed.value && !reconnecting.value);
  const saidAround = computed<boolean>(() => around !== null && (around.saidAround.value || around.reconnecting.value));
  const failure: ReadFailure = { shown, reconnecting, saidAround };

  provide(READ_FAILURE, failure);

  return failure;
}

// Each ending's key into the language pack; the room puts the words on the screen. A skip has
// none: a round that passed without a word leaves nothing in the room.
const SILENT_OUTCOMES: Record<string, string> = {
  "run-failed": "room.status.outcome_run_failed",
  // A round the agency's restart or the rest cut is said as cut and carried on, never as failed or finished.
  "run-cut": "room.status.outcome_run_cut",
  "run-stopped": "room.status.outcome_run_stopped",
  // The commonest silent ending of the lot: the round read what was said and judged that the
  // person is still typing, so it said nothing and left the room to finish.
  waited: "room.status.outcome_waited"
};
export { otherAnswererOf };

// Which round of a room a run is: its speaker's name, which every event of the round carries. A room two agents answer
// holds a round of each at once, and each begins, moves and ends by this key alone; whose the name is plays no part.
export function runKey(speaker: RoundSpeaker | null | undefined): string {
  return speaker === undefined || speaker === null ? "" : `speaker:${speaker.name}`;
}

// The rounds this room's picture holds right now, one to a speaker. A round that hands over to the
// next one registers that one before it lets go of its own, so for a moment two stand for the
// same speaker; the newer is the one that is still going.
// Where a round stands by the picture: waiting where the picture names the Job it waits on, and what
// the events last said otherwise — save a wait the picture no longer holds, which is over.
export function pictureProgress(round: Pick<ChatRound, "waiting">, progress: RunProgress | null): RunProgress | null {
  if (round.waiting !== undefined && round.waiting !== null) {
    return { ...emptyRunProgress, phase: "waiting", waitingFor: round.waiting };
  }

  return progress?.phase === "waiting" ? null : progress;
}

// A progress with nothing in it yet, which a picture-only state fills in.
const emptyRunProgress: RunProgress = {
  phase: "thinking",
  tool: null,
  thinkingTokens: null,
  contextTokens: null,
  cacheReadTokens: null,
  requestId: null,
  spent: null,
  writtenTokens: null,
  actions: [],
  droppedActions: 0,
  droppedContext: 0,
  said: []
};

// A room's rounds with one speaker's put in where it stood, or after the others where it is new.
/** What a round's pictures counted: its thinking and written tokens, and what its requests spent. */
export interface CountedSoFar {
  thinkingTokens: number;
  writtenTokens: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

// What one picture counted, nothing where it says nothing.
function countedOf(progress: RunProgress | null): CountedSoFar {
  return {
    thinkingTokens: progress?.thinkingTokens ?? 0,
    writtenTokens: progress?.writtenTokens ?? 0,
    inputTokens: progress?.spent?.inputTokens ?? 0,
    cacheReadTokens: progress?.spent?.cacheReadTokens ?? 0,
    cacheWriteTokens: progress?.spent?.cacheWriteTokens ?? 0
  };
}

function countedTotal(counted: CountedSoFar): number {
  return counted.thinkingTokens + counted.writtenTokens + counted.inputTokens + counted.cacheReadTokens + counted.cacheWriteTokens;
}

/** The counts a round's earlier pictures reached together with one more's, each kind added. */
export function addedCounts(carried: CountedSoFar | undefined, more: CountedSoFar): CountedSoFar {
  return {
    thinkingTokens: (carried?.thinkingTokens ?? 0) + more.thinkingTokens,
    writtenTokens: (carried?.writtenTokens ?? 0) + more.writtenTokens,
    inputTokens: (carried?.inputTokens ?? 0) + more.inputTokens,
    cacheReadTokens: (carried?.cacheReadTokens ?? 0) + more.cacheReadTokens,
    cacheWriteTokens: (carried?.cacheWriteTokens ?? 0) + more.cacheWriteTokens
  };
}

// What a round carries as its next picture comes: a picture's counts only ever grow, so one counting less than the
// last started over, and the last one's counts go to what the round carries.
function carriedPast(was: RunState, next: RunProgress): CountedSoFar | undefined {
  const last = countedOf(was.progress);

  return countedTotal(countedOf(next)) < countedTotal(last) ? addedCounts(was.carried, last) : was.carried;
}

function putRun(runs: readonly RunState[], state: RunState): RunState[] {
  const key = runKey(state.speaker);

  return runs.some((run) => runKey(run.speaker) === key)
    ? runs.map((run) => (runKey(run.speaker) === key ? state : run))
    : [...runs, state];
}

function withRoom(rooms: ReadonlyMap<number, RunState[]>, chatId: number, runs: RunState[]): ReadonlyMap<number, RunState[]> {
  const next = new Map(rooms);

  if (runs.length === 0) {
    next.delete(chatId);
  } else {
    next.set(chatId, runs);
  }

  return next;
}

// The bot's picture standing the whole record: a round it holds stands from where the round itself
// began, keeping what the events last said of it, and a round it has let go of is over. The message a
// round reads last is the picture's where it names one, since a message pushed into the round moves
// it on with no event of its own, and the round's start is not the only screen that needs it.
function picturedRounds(rooms: ReadonlyMap<number, RunState[]>, rounds: ChatRound[], ended: ReadonlyMap<string, RoundEnding>): ReadonlyMap<number, RunState[]> {
  const next = new Map<number, RunState[]>();

  for (const round of rounds) {
    const over = ended.get(endedKey(round.chatId, round.speaker));

    // A round its speaker's ending in this room already closed, which the picture holds until the round lets go. A
    // round that has taken in a message since reads past that ending, so it is a later send and stands.
    if (over !== undefined && round.since <= over.at && (round.messageId == null || round.messageId === over.read)) continue;

    const key = runKey(round.speaker);
    const held = rooms.get(round.chatId)?.find((run) => runKey(run.speaker) === key);
    // A picture whose round began after the one the record holds is a later round of the same speaker, not that
    // round seen again: the record's line of it is let go of whole, so what the last round said of itself — its
    // progress and the line it was reading — never stands under this one (docs/web.md, the room screen's
    // progress lines). A round that began no later is the same round, and keeps what was last said of it.
    const was = held !== undefined && round.since <= held.startedAt ? held : undefined;
    const received: RoundReceived = { messages: round.messages, instructions: round.instructions };
    // A round the picture says waits for its engine reads as waiting, and stops reading so once it
    // says it does not, so a screen opened mid-wait shows the wait as one that watched it begin.
    const progress = pictureProgress(round, was?.progress ?? null);
    const messageId = round.messageId === undefined ? was?.messageId ?? null : round.messageId;
    const speaker = round.speaker ?? undefined;
    const state: RunState = was === undefined
      ? { messageId, startedAt: round.since, received, progress, ...(speaker === undefined ? {} : { speaker }) }
      : { ...was, messageId, received, progress };

    next.set(round.chatId, putRun(next.get(round.chatId) ?? [], state));
  }

  return sameRoomsKept(rooms, next);
}

// The record a picture stands, with every room it left as it was kept as the very rounds already held, and the
// very record where it left every room so, so a picture that moved nothing hands the screens nothing new.
function sameRoomsKept(before: ReadonlyMap<number, RunState[]>, next: Map<number, RunState[]>): ReadonlyMap<number, RunState[]> {
  let moved = before.size !== next.size;

  for (const [chatId, runs] of next) {
    const had = before.get(chatId);

    if (had !== undefined && JSON.stringify(had) === JSON.stringify(runs)) {
      next.set(chatId, had);
    } else {
      moved = true;
    }
  }

  return moved ? next : before;
}

// The tab's record of every room's rounds after one event. A round is in flight from the moment the
// session is handed something to read until the bot says it sent, skipped, waited or failed, and
// it is read from two places that say the same thing: the events that begin and end it, and the
// bot's own picture, which is what a tab has when it was not there for the beginning. A room two supervisors
// answer can have a round of each going at once, one to a speaker. An event
// that moves nothing hands the same record back.
export function stepRoomRounds(rooms: ReadonlyMap<number, RunState[]>, event: BotEvent, ended: ReadonlyMap<string, RoundEnding> = new Map()): ReadonlyMap<number, RunState[]> {
  if (event.type === "live") {
    // A bot that says nothing about its rounds leaves the record to the events alone.
    const rounds = event.live?.rounds;

    return rounds === undefined ? rooms : picturedRounds(rooms, rounds, ended);
  }

  const held = rooms.get(event.chatId) ?? [];
  const key = runKey(event.speaker);
  const was = held.find((run) => runKey(run.speaker) === key);

  if (event.type === "run-started") {
    const speaker = event.speaker ?? undefined;
    // A start while the speaker's round still stands is a later send of it: what the round counted so far is carried,
    // since the new send's picture counts from nothing.
    const carried = was === undefined ? undefined : was.progress === null ? was.carried : addedCounts(was.carried, countedOf(was.progress));

    return withRoom(rooms, event.chatId, putRun(held, {
      messageId: event.messageId,
      startedAt: toUnixSeconds(event.at),
      received: event.received ?? was?.received ?? null,
      progress: null,
      ...(carried === undefined ? {} : { carried }),
      ...(speaker === undefined ? {} : { speaker })
    }));
  }

  // What the round is doing right now. It replaces the last picture rather than adding to it: it is
  // only where the round stands at this second, and what it says of itself goes with it whole — a
  // picture that brings no line leaves none standing, so a line shows only while the round is at the
  // stage that wrote it (docs/web.md, the room screen's progress lines).
  if (event.type === "run-progress") {
    if (was === undefined || event.progress === undefined) return rooms;

    const progress = event.progress;

    // A picture saying again what the last one said moves nothing (docs/web.md, 「What the stream costs a tab」).
    if (was.progress !== null && JSON.stringify(was.progress) === JSON.stringify(progress)) return rooms;

    const carried = carriedPast(was, progress);

    return withRoom(rooms, event.chatId, putRun(held, { ...was, progress, ...(carried === undefined ? {} : { carried }) }));
  }

  // A round of the instruction pipeline starting: the speaker's round is now on it. The pipeline's end leaves the line as
  // any round's again until the round itself ends. The rows written as rounds are answered move nothing, so a round that
  // waits after its message round's start stands on it with no row to come. A start that names no input is the
  // message round's, the one that carries the room's words. A draft event reaches the round of the speaker it names.
  if (event.type === "draft") {
    if (was === undefined) return rooms;

    if (event.kind === "end") {
      const { step: _ended, ...rest } = was;

      return was.step === undefined ? rooms : withRoom(rooms, event.chatId, putRun(held, rest));
    }

    if (event.kind !== "start" || typeof event.number !== "number" || typeof event.count !== "number") return rooms;

    const step: PipelineStep = { number: event.number, count: event.count, question: event.question ?? "", input: event.input === "system" ? "system" : "message" };

    return withRoom(rooms, event.chatId, putRun(held, { ...was, step }));
  }

  // A round ends four ways and nothing else closes one. The room's own archive and the queue move
  // while a run is still going, and neither of them is news about the run.
  if (ROUND_ENDED.includes(event.type) && was !== undefined) {
    return withRoom(rooms, event.chatId, held.filter((run) => runKey(run.speaker) !== key));
  }

  return rooms;
}

// One speaker's rounds in one room, as the marks of rounds already over are kept.
function endedKey(chatId: number, speaker: RoundSpeaker | null | undefined): string {
  return `${chatId} ${runKey(speaker)}`;
}

// A round the stream said was over: the moment it said so, and the message the round read last as the record held it.
export interface RoundEnding {
  at: number;
  read: ExactMessageId | null;
}

// The rounds the stream said were over, by room and speaker, each with the moment it said so and the message it read
// last, after one event (docs/web.md, 「Room screen」). The bot keeps a round in its picture
// until the round lets go of the room, which is after its answer went out — the voice briefing's summary of a notice
// asked of the same session, a fold, the round's own bookkeeping — so a picture taken in between still holds the round
// the events closed, and the record would take it back and stand its block again under the answer. A round of the
// picture that began no later than the mark and reads the same message is that round; one reading a message pushed
// into the round since is a later send of it. The speaker's next start lets the mark go, and so does a picture
// holding no round of that speaker in that room, the round having let go. An event that moves nothing hands the same
// marks back.
export function stepEndedRounds(
  ended: ReadonlyMap<string, RoundEnding>,
  event: BotEvent,
  rooms: ReadonlyMap<number, RunState[]> = new Map()
): ReadonlyMap<string, RoundEnding> {
  if (event.type === "live") {
    const rounds = event.live?.rounds;

    if (rounds === undefined || ended.size === 0) return ended;

    const held = new Set(rounds.map((round) => endedKey(round.chatId, round.speaker)));
    const kept = new Map([...ended].filter(([key]) => held.has(key)));

    return kept.size === ended.size ? ended : kept;
  }

  const key = endedKey(event.chatId, event.speaker);

  if (event.type === "run-started") {
    if (!ended.has(key)) return ended;

    const next = new Map(ended);

    next.delete(key);

    return next;
  }

  if (!ROUND_ENDED.includes(event.type)) return ended;

  const read = rooms.get(event.chatId)?.find((run) => runKey(run.speaker) === runKey(event.speaker))?.messageId ?? null;

  return new Map(ended).set(key, { at: toUnixSeconds(event.at), read });
}

// How long the reason for a silent run stays on the screen.
const OUTCOME_LIFETIME_MS = 20_000;
// How long a round that sent its answer stands its block past the ending's read while the answer is not yet in the
// room's feed. The bot files the answer before it says the round sent it, so that read brings it in the ordinary run
// of things; this is only how long a read that failed, or an answer filed out of sight, holds the block.
export const ANSWER_WAIT_MS = 15_000;

// What one room is doing right now, read off the tab's record of every room's rounds, so a screen
// opened onto a room — coming back from another, as much as arriving mid-round — stands the rounds
// already going there. A room two supervisors answer can have a round of each going at once, and each stands as
// its own block.
export function useRoomRun(chatId: number, handlers: RoomRunHandlers): RoomRun {
  const going = roomRuns(chatId);
  const outcome = ref<RoomOutcome | null>(null);

  let fading: ReturnType<typeof setTimeout> | null = null;

  // A round that has ended and whose answer the room is still reading. The block stands through it:
  // taking it away at the ending would leave the conversation short by the block's own height
  // until the read came back, so the feed would shrink and grow again and a reader at the bottom
  // would be jerked twice for one answer. The count is what tells one ending from the next — a run
  // that starts while an earlier one is still being read owns the block from that moment, and the
  // earlier read no longer has anything to clear. Both are kept per speaker.
  const endings = new Map<string, number>();
  const settling = ref<RunState[]>([]);
  // The speakers whose round sent its answer and whose block stands until that answer is in the room's feed, each
  // with the clock that lets it go should the answer never come.
  const awaiting = shallowRef<ReadonlyMap<string, ReturnType<typeof setTimeout> | null>>(new Map());

  // The rounds going here, after the blocks still standing through their ending. A speaker whose
  // next round has begun stands as that round.
  const runs = computed<RunState[]>(() => {
    const speaking = new Set(going.value.map((run) => runKey(run.speaker)));

    return [...settling.value.filter((run) => !speaking.has(runKey(run.speaker))), ...going.value];
  });

  function unsettle(key: string): void {
    settling.value = settling.value.filter((run) => runKey(run.speaker) !== key);
    stopAwaiting(key);
  }

  function stopAwaiting(key: string): void {
    if (!awaiting.value.has(key)) return;

    const clock = awaiting.value.get(key);

    if (clock !== null && clock !== undefined) clearTimeout(clock);

    const next = new Map(awaiting.value);

    next.delete(key);
    awaiting.value = next;
  }

  function holdFor(key: string, clock: ReturnType<typeof setTimeout> | null): void {
    const before = awaiting.value.get(key);

    if (before !== null && before !== undefined) clearTimeout(before);

    awaiting.value = new Map(awaiting.value).set(key, clock);
  }

  // A block waiting on its answer gives its place up once the answer is in the feed, in the update after the one
  // the answer arrived in: the answer has then already taken the block's place, so what follows the block's
  // going comes once the answer stands, never in the same update as it.
  if (handlers.answered !== undefined) {
    const answered = handlers.answered;

    watch(
      () => settling.value.filter((run) => awaiting.value.has(runKey(run.speaker)) && answered(run)).map((run) => runKey(run.speaker)),
      (keys) => keys.forEach(unsettle),
      { flush: "post" }
    );
  }

  function announce(event: BotEvent): void {
    const speaker = otherAnswererOf(event.speaker);
    const label = SILENT_OUTCOMES[event.type];

    outcome.value = label === undefined ? null : { key: label, ...(speaker === undefined ? {} : { speaker }) };

    if (fading !== null) {
      clearTimeout(fading);
      fading = null;
    }

    if (label !== undefined) {
      fading = setTimeout(() => {
        outcome.value = null;
      }, OUTCOME_LIFETIME_MS);
    }
  }

  useBotEvents((event) => {
    if (event.chatId !== chatId) {
      return;
    }

    const key = runKey(event.speaker);

    if (event.type === "draft") return;

    if (event.type === "run-started") {
      endings.set(key, (endings.get(key) ?? 0) + 1);
      unsettle(key);
      outcome.value = null;

      return;
    }

    if (event.type === "judgement") {
      if (event.messageId !== null && event.stage !== undefined && event.verdict !== undefined) {
        handlers.onJudgement({
          // The live row stands in for the archived one until the page carrying it arrives,
          // and its id is the event's so it can never be taken for a row of the archive.
          id: -event.id,
          chatId: event.chatId,
          messageId: event.messageId,
          stage: event.stage,
          verdict: event.verdict,
          detail: event.detail ?? null,
          createdAt: toUnixSeconds(event.at),
          ...(event.lines === undefined || event.lines.length === 0 ? {} : { lines: event.lines })
        });
      }

      return;
    }

    if (!ROUND_ENDED.includes(event.type)) {
      return;
    }

    const ending = (endings.get(key) ?? 0) + 1;
    // The record has not yet heard this ending, so it still holds the round as it stood, with the progress a frame
    // not yet drawn may still hold. A round that sent stands naming the message it sent, which is the answer its block
    // waits on.
    const held = roundsNow.get(chatId)?.find((run) => runKey(run.speaker) === key);
    const last = held !== undefined && event.type === "sent" && event.messageId !== null ? { ...held, answer: event.messageId } : held;

    endings.set(key, ending);

    if (last !== undefined) {
      settling.value = [...settling.value.filter((run) => runKey(run.speaker) !== key), last];
    }

    // A round that sent its answer stands its block until that answer is in the feed, by whichever read brings it.
    const answers = event.type === "sent" && last !== undefined && handlers.answered !== undefined;

    if (answers) {
      holdFor(key, null);
    } else {
      stopAwaiting(key);
    }

    announce(event);

    // A read that failed is still a read that is over: the block has waited as long as there was
    // anything to wait for, and standing on because the archive would not answer would leave a
    // round that ended hours ago saying it was still going. A round that sent waits a little longer for its
    // answer, and no longer than that.
    void Promise.resolve(handlers.onSettled()).catch(() => undefined).finally(() => {
      if (endings.get(key) !== ending || !settling.value.some((run) => runKey(run.speaker) === key)) {
        return;
      }

      if (answers && last !== undefined && awaiting.value.has(key) && handlers.answered?.(last) !== true) {
        holdFor(key, setTimeout(() => {
          if (endings.get(key) === ending) unsettle(key);
        }, ANSWER_WAIT_MS));

        return;
      }

      unsettle(key);
    });
  });

  onScopeDispose(() => {
    if (fading !== null) {
      clearTimeout(fading);
    }

    for (const clock of awaiting.value.values()) {
      if (clock !== null) clearTimeout(clock);
    }
  });

  return { runs, running: going, current: readonly(streamState().current), outcome };
}

// A round of the chat agent's going right now, in whichever room, with what its stream last said.
export interface ChatRoundProgress {
  chatId: number;
  progress: RunProgress | null;
}

// The bot's picture of what is running: the one the tab already holds, at once, and each one after
// it as it comes, so a screen opened while the stream was already open has it before the bot next
// moves.
export function useLivePicture(onPicture: (picture: LiveSnapshot) => void): void {
  if (pictured !== null) {
    onPicture(pictured);
  }

  useBotEvents((event) => {
    if (event.type === "live" && event.live !== undefined) {
      onPicture(event.live);
    }
  });
}

// The default answerer's own round in each room that has one, out of the tab's record of every room's rounds. Another
// supervisor's round is not the default answerer's, so it is passed over here. The stream is held
// for as long as the screen asking stands, since nothing moves the record while no stream is open.
export function useBmoRounds(): Readonly<Ref<ReadonlyMap<number, RunState>>> {
  const record = allRoomRounds();

  useBotEvents(() => undefined);

  return computed(() => {
    const own = new Map<number, RunState>();

    for (const [chatId, runs] of record.value) {
      const run = runs.find((held) => otherAnswererOf(held.speaker) === undefined);

      if (run !== undefined) {
        own.set(chatId, run);
      }
    }

    return own;
  });
}

// Every round of the chat agent's that is going, in the order the rooms began answering.
export function useChatRounds(): Readonly<Ref<ChatRoundProgress[]>> {
  const own = useBmoRounds();

  return computed(() => [...own.value].map(([chatId, run]) => ({ chatId, progress: run.progress })));
}

// The supervisors whose round runs now in any room: each round's speaker by its name, and a round naming none under the
// default answerer's.
export function useSupervisorsAnswering(): Readonly<Ref<ReadonlySet<string>>> {
  const record = standsShape();

  useBotEvents(() => undefined);

  return computed<ReadonlySet<string>>((before) => {
    const names = new Set([...record.value.values()].flatMap((runs) => runs.map((run) => otherAnswererOf(run.speaker)?.name ?? defaultAnswererName())));

    return before !== undefined && before.size === names.size && [...names].every((name) => before.has(name)) ? before : names;
  });
}

// Every supervisor's rounds that run now, by the supervisor's name: the room each runs in and when it began, in epoch
// seconds, a round naming no speaker standing under the default answerer's. A row only listening, or one standing
// through its ending, is no round running. Null until the stream has handed the bot's picture, since an empty record
// then says nothing of what runs.
export function useSupervisorRounds(): Readonly<Ref<ReadonlyMap<string, { chatId: number; startedAt: number }[]> | null>> {
  const record = standsShape();
  const heard = roundsPictured();

  useBotEvents(() => undefined);

  return computed(() => {
    if (!heard.value) return null;

    const rounds = new Map<string, { chatId: number; startedAt: number }[]>();

    for (const [chatId, runs] of record.value) {
      for (const run of runs.filter((held) => held.answer === undefined)) {
        const name = otherAnswererOf(run.speaker)?.name ?? defaultAnswererName();

        rounds.set(name, [...(rounds.get(name) ?? []), { chatId, startedAt: run.startedAt }]);
      }
    }

    return rounds;
  });
}


// One of the console's words on the tab's one stream: called on that word and each time the stream opens or
// opens again.
function useConsoleWord(word: ConsoleWord, onChange: () => void): void {
  if (import.meta.server) {
    return;
  }

  const hearing = wordListeners.get(word)!;

  onMounted(() => {
    hearing.add(onChange);

    if (holders() === 1) {
      open();
    }
  });

  onScopeDispose(() => {
    hearing.delete(onChange);

    if (holders() === 0) {
      close();
    }
  });
}

// The console's word that the deployment moved (docs/web.md, 「Deployment in the title bar」).
export function useDeployEvents(onChange: () => void): void {
  useConsoleWord("deploy", onChange);
}

// The console's word that the testbed's queue changed (docs/web.md, the TODO panel's section).
export function useTestbedEvents(onChange: () => void): void {
  useConsoleWord("testbed", onChange);
}

// The console's word that a unit whose screen carries a sidebar count said something moved (docs/web.md, 「Sidebar」).
export function useSidebarCountEvents(onChange: () => void): void {
  useConsoleWord("sidebar-counts", onChange);
}

// The console's word that the reader's rooms changed: a room they were let into or opened, or one they left or were
// taken out of (docs/web.md, the room screen's section on opening a room and letting people in).
export function useOwnRoomsEvents(onChange: () => void): void {
  useConsoleWord("rooms", onChange);
}

// The console's word that the face behind people's numbers moved: a link made, an account's identity taken away with
// it, or an account's registered picture set or taken away (docs/web.md, 「Profile photos」).
export function useSenderLinkEvents(onChange: () => void): void {
  useConsoleWord("senders", onChange);
}

// The console's word that a reading of remaining usage was stored (docs/web.md, 「Usage in the title bar」).
export function useUsageEvents(onChange: () => void): void {
  useConsoleWord("usage", onChange);
}
