// The shapes of what is running now, as the live screens read it.

import type { AgentLogContextState, AgentLogTool, AgentMode } from "./agent-shapes";
import type { LiveVoicePhase } from "./live-talk";
import type { ExactMessageId, JudgementLine, VoiceBriefing } from "./room-shapes";

// The shapes of units not yet split, which no screen of this console reads while they are not.

/** The emotion a voice briefing is spoken with, as the voice unit names it. */
export type BriefingEmotion = string;

// One run that is going on right now, as the bot reports it. A gate runs inside the bot, so
// the bot's own memory is the whole truth of it; a runner, an editor and a job worker run in
// units of their own, and the bot asks the unit whether the run is still there.
/**
 * What a stop is aimed at, as every row of the picture names it (the agency's `docs/agent-control.md`
 * 「Stopping」). The kind decides the reach: a chat round and a gate stand in the bot's own host and
 * are named by their execution, a runner, an editor and a job worker by their unit, and a work
 * order by its item.
 */
export type StopTargetKind = "execution" | "unit" | "item";

export interface StopTarget {
  kind: StopTargetKind;
  id: string;
}

export interface LiveRun {
  id: number;
  kind: LiveRunKind;
  agent: string;
  chatId: number | null;
  messageId: ExactMessageId | null;
  startedAt: number;
  // The unit this run stands in, and what a stop from the board names. Null for a gate.
  unit: string | null;
  // The ceiling this run is held to, null where it has none; a search has none.
  capSeconds: number | null;
  // A search run alone: basic, thorough or exhaustive.
  depth: string | null;
  // Actual worker provider/model once started; requested model until then.
  mode?: AgentMode | null;
  model: string | null;
  // Who set this run off: the console, or the chat whose session launched it. Null for a gate,
  // and for a run whose launcher was the chat it belongs to.
  startedBy: string | null;
  // A worker run alone: which TODO item it is a run of. The item is the only number shown for a
  // run; one with no item behind it carries none.
  todoId: number | null;
  // A worker run alone: the repository it runs in and the checkout of it, each null where the agency names none.
  repository?: string | null;
  checkout?: string | null;
  // A worker run with no item alone: why it was launched, as its launcher wrote it, which a screen
  // shows where an item's number would stand. Absent or null for every other run.
  purpose?: string | null;
  // How far the work order this run is a step of has come — stage 2/3, building 1/4, design — in the
  // bot's own words. Null for a run that is no step of an order under way.
  progress: string | null;
  // Which step of a series its opener planned this run is — a batch of a room's person-book run —
  // and how many the series has. Absent or null for a run that is no step of one.
  step?: { step: number; steps: number } | null;
  // A worker run alone: standing still on a pane confirmation put to the owner, or on a question it
  // asked them. Absent or null for a run that waits on nobody.
  waiting?: "confirmation" | "question" | null;
  // What a stop on this row is aimed at. The bot names it per row, so no screen works one out from
  // the row's shape; null where there is nothing to aim at, and absent from a picture a bot drew
  // before it carried one.
  stop?: StopTarget | null;
}

export type LiveRunKind = "gate" | "runner" | "worker";

// A chat whose context is being folded up. The fold opens no row and writes no ending, so the
// bot's own picture is the only place it can be read while it is happening.
export interface ChatCompaction {
  chatId: number;
  since: number;
}

// What a round was handed to read: the room's own messages, and the quiet instructions put in
// front of them. A figure the bot did not supply is not made up from anything else on screen.
export interface RoundReceived {
  messages: number;
  instructions: number;
}

// A chat answering a round right now. Like a fold it opens no row and writes no ending, so the
// bot's own picture is the only place it can be read while it is going on — which is what lets a
// screen that arrives in the middle of a round, or comes back from a dropped stream, show it.
// Who answers a round, as the receiver names it on every event of the round and on the round its picture holds: the
// number the agent's words stand under in the room, or null where the room gives it none, and the agent's
// registration name, which tells the default answerer's round from another supervisor's and is never shown as it is.
export interface RoundSpeaker {
  id: number | null;
  name: string;
}

export interface ChatRound extends RoundReceived {
  chatId: number;
  since: number;
  // The newest message the round carries, which it reads last and which its gates and answer judge;
  // null for a round carrying none, absent from a bot that does not say.
  messageId?: ExactMessageId | null;
  // Whose round it is, so a room two agents answer holds a round of each at once; null where the room gives none.
  speaker?: RoundSpeaker | null;
  // The Job the round waits on for its engine, while it waits; null or absent once it runs.
  waiting?: EngineHold | null;
  // The chat agent answering stands in no unit, so its stop is named by the execution the round's run opened.
  stop?: StopTarget | null;
}

// The Job a round waits on: its number, and the item it is a run of, where it is one.
export interface EngineHold {
  jobId: number;
  todoId: number | null;
}

// A message the bot has put into its room's queue for the chat agent which no round of its has taken yet, the
// newest of each room alone; it is waiting to be judged.
export interface QueuedMessage {
  chatId: number;
  messageId: ExactMessageId;
  since: number;
}

export interface LiveSnapshot {
  at: number;
  // The runs going beside the chat. Absent from the receiver's picture, since no unit serves them
  // (docs/boundary.md, 「Gaps the console meets」).
  runs?: LiveRun[];
  compacting: ChatCompaction[];
  rounds: ChatRound[];
  // Absent from a bot that does not say.
  queued?: QueuedMessage[];
}

export type BotEventType =
  | "avatars-updated"
  | "queued"
  | "run-started"
  | "judgement"
  | "sent"
  | "skipped"
  | "run-failed"
  // The round's send was cut before it ended, by the agency's restart or the rest, and the room's next round
  // carries its work on: nothing broke, and nothing is finished either.
  | "run-cut"
  // The round ended because somebody stopped the run: nothing failed and nothing is reported as a
  // breakdown.
  | "run-stopped"
  // The round ended by waiting for more of what someone is still typing: nothing was said and
  // nothing failed.
  | "waited"
  | "live"
  // What the session's own send is doing right now, as its stream says it.
  | "run-progress"
  // A round of the instruction pipeline started or ended, or the pipeline did, as the receiver's round log
  // wrote it (the receiver's docs/instruction.md, 「The round log」).
  | "draft"
  // The TODO changed. What it holds now is read from the archive, so the event says only that.
  | "todo"
  // The talk about one item moved: the owner said something, or the chat agent's answer on it ended.
  | "todo-talk"
  // The talk about one document in the document viewer moved, the same way.
  | "document-talk"
  // The talk under one code review moved, the same way.
  | "code-review-talk"
  // A code review was made, or a TODO row was filed out of one.
  | "code-review"
  // A part of a document's translation was written, or a translation stopped without one.
  | "document-translation"
  // A room's session was closed and a new one opened with a summary of it, because re-writing
  // the old context cost more than starting over.
  | "session-replaced"
  // A room's answer came off a lesser model than the one it was launched on, because the
  // account's safeguard refused that model on the session's context.
  | "downgraded"
  // A message arrived in a room and was archived. What the room now holds is read from the
  // archive, so the event says only which room and which message.
  | "message"
  // The record kept an act on a message — a reaction, a pin, an edit or a delete — and the message is read again.
  | "message-changed"
  // A room's window was opened, moved on or shut. How long it has left is read from the archive.
  | "window"
  // A room's window closed, by its time or early, as the receiver tells it once (the receiver's docs/wake.md, 「The
  // names and the window」).
  | "window-closed"
  // A node's state moved or the node list changed. What it holds is read from the archive.
  | "nodes"
  // The Laya server's health moved. What it holds is read from the archive.
  | "laya"
  // A voice briefing was put in a room. The message is the voice message, by which the console
  // serves its sound (the voice unit's docs/voice-briefing.md).
  | "briefing"
  // A room's registration was removed with its whole record. It names the room, which no screen
  // shows again.
  | "room-removed"
  // A room's messages and files were cleared and the room stands. It names the room, whose screens read their messages
  // again.
  | "room-cleared"
  // A room was given another number and is the room under that number now. It names the number the room was under;
  // where the room is now is asked of the server, which answers whoever reads it there.
  | "room-moved"
  // One of an agent's runs or sessions began, moved or stopped, as the agency publishes it: what a log and a
  // stepper of that agent read again on.
  | "agency-run"
  // The signed-in account read a room up to a message, in this tab or another, on the console's own word.
  | "room-read"
  // Another device of the signed-in account is sounding a line of its live talk, on the console's own word.
  | "live-voice"
  // One of the voice engine's briefings was taken in, ended, or named its line (its `docs/boundary-api.md`,
  // 「Events」).
  | "voice-briefing"
  // The voice engine stopped a room's briefings, or every room's, and the player falls silent for them (its
  // `docs/boundary-api.md`, 「Briefings」).
  | "voice-briefings-stopped"
  // A job the agency runs for a room started, changed or ended. What runs now is read from the agency's job
  // list, so the event says only that it moved.
  | "worker-run"
  // A supervisor, a role or a repository changed or went, or a role's slot was asked, let in or given back, as the
  // agency publishes it: what the agent lists and the agents' state read again on.
  | "agency-catalogue"
  // A Claude account's login or node token was found near its end or gone.
  | "agency-account"
  // Background work a supervisor's program runs for a room began or ended, as the agency publishes it: what the room's
  // list of what is under way reads again on. It names the room it was launched in, nought for none.
  | "agency-background"
  // Somebody started or stopped writing in a room, as the receiver tells it with no id (docs/web.md, 「Presence and
  // typing」). A tab holds it apart from the numbered events: `TypingEvent`.
  | "typing"
  // Somebody's presence in a room, told the same way: `PresenceEvent`.
  | "presence"
  // The loop of a supervisor who answers the room, a mark of the present like the two above.
  | "loop";

// Whether a person is reachable now (bmo-chat's docs/presence.md, 「Presence」).
export type PresenceState = "online" | "away" | "offline";

// Who writes or is reachable, as the receiver's stream names them: a console account, a chat service's person linked to
// no account, or the room's answerer.
export type PresenceWho =
  | { kind: "account"; account: number }
  | { kind: "person"; via: string; personId: number }
  | { kind: "answerer" };

// A typing mark as the stream tells it: on for `lastsMs` unless told again, null for a mark that stands until told
// off. Like every event of the present it carries no id.
export interface TypingEvent {
  id: null;
  type: "typing";
  chatId: number;
  who: PresenceWho;
  // The speaker whose mark the answerer's typing is, or absent where the mark is a person's.
  speaker?: RoundSpeaker | null;
  on: boolean;
  lastsMs: number | null;
}

// What a supervisor's loop is doing now, as the receiver names it.
export type LoopState = "thinking" | "writing" | "command" | "reading" | "editing" | "searching" | "web" | "tool" | "working";

// The words and the calls of the work a loop is at, which the receiver sends only to a room that may see them.
export interface LoopWork {
  said: string | null;
  tools: readonly LoopTool[];
}

export interface LoopTool {
  name: string | null;
  text: string;
  state: "succeeded" | "failed" | null;
}

// A supervisor's loop as the stream tells it in each room the supervisor answers: on from `since` while its program
// runs, `movedAt` the last time it was seen to move, `here` whether all it does is that room's own work, `alone`
// whether the room holds only the supervisor and the person it serves, `tokens` what the loop has put out. Like every
// event of the present it carries no id.
export interface LoopEvent {
  id: null;
  type: "loop";
  chatId: number;
  speaker: RoundSpeaker;
  on: boolean;
  since: number;
  movedAt: number;
  here: boolean;
  alone?: boolean;
  state?: LoopState;
  tokens?: number;
  work?: LoopWork;
}

// A presence as the stream tells it in one room: the state, null where unknown or hidden, and the last moment seen,
// in epoch milliseconds.
export interface PresenceEvent {
  id: null;
  type: "presence";
  chatId: number;
  who: PresenceWho;
  state: PresenceState | null;
  lastSeenAt: number | null;
}

// The name of the console's own frame an account's presence is handed under, by account and with no room, to the
// readers of the account's company (docs/web.md, 「Presence and typing」).
export const ACCOUNT_PRESENCE_EVENT = "account-presence";

// An account's presence as the console hands it by account: the account's presence gathered from all its sources, the
// state null where unknown or hidden. Like every event of the present it carries no id.
export interface AccountPresenceEvent {
  account: number;
  state: PresenceState | null;
  lastSeenAt: number | null;
}

// The ways a round ends: the bot answered, it held its peace, its run failed, its run was cut to be carried on,
// somebody stopped it, or it did nothing but wait for the rest of what someone is typing. Whatever a round moves — a
// session's context, a usage window, the archive of a room — stands still again by the time one
// arrives.
export const ROUND_ENDED: readonly BotEventType[] = ["sent", "skipped", "run-failed", "run-cut", "run-stopped", "waited"];

// What a listener needs of a briefing beyond the message it went out as.
export interface BriefingNews {
  text: string;
  // How long the sound runs, where it could be read off the file.
  seconds: number | null;
  // When it went out, in epoch milliseconds.
  sentAt: number;
  // The emotion it was spoken with, where one was named. The island draws no face and ignores it.
  emotion?: BriefingEmotion;
  // The face it shows, as the face's own entry answered for its emotion. The island draws no face and ignores it.
  expression?: string;
  // What a summary is about, in one line, which a listener shows in place of the words.
  title?: string;
  // Whether a listener plays it by itself; one that does not say is played.
  autoplay?: boolean;
}

interface BotEventFields {
  id: number;
  at: number;
  type: BotEventType;
  chatId: number;
  messageId: ExactMessageId | null;
  stage?: string;
  verdict?: string;
  detail?: string | null;
  // A judgement event: the lines its model read of its candidates, where the stream hands them.
  lines?: JudgementLine[];
  // A live event belongs to no room and carries the whole picture rather than a change to it.
  live?: LiveSnapshot;
  // A run-started event alone: what the round was handed, as it stood when the round opened.
  received?: RoundReceived;
  // A round's events: who is answering, so each speaker's ending closes that speaker's round and not another one
  // going in the same room. Null on an event that is no round's, or of a room no round has begun in.
  speaker?: RoundSpeaker | null;
  // A run-progress event alone: where the round is and what its stream has counted so far.
  progress?: RunProgress;
  // A sent event and a draft event: the round the answer went out in, which every message of that answer names.
  round?: string;
  // A draft event alone: the row of the round log it tells — its number in the pipeline, its name, its kind and how
  // it ended — never the answer itself.
  number?: number;
  question?: string;
  kind?: string;
  outcome?: string;
  // A draft event of kind `start` alone: how many rounds of its sort the pipeline asks, the one it tells being `number`
  // of them, and what it carries: `message` for the message round, `system` for a system instruction.
  count?: number;
  input?: string;
  // A briefing event alone.
  briefing?: BriefingNews;
}

export type BotEvent = BotEventFields & ({
  type: "todo-talk";
  todoId: number;
  document?: never;
} | {
  // The TODO moved, or a job of the agency's started, changed or ended. Where the event names the one item it moved,
  // that item; absent where it names none, or where items came or went, which the board reads whole.
  type: "todo" | "worker-run";
  todoId?: number;
  document?: never;
  review?: never;
} | {
  type: "document-talk" | "document-translation";
  // The document's name, its root and its path inside that root.
  document: string;
  todoId?: never;
} | {
  type: "code-review-talk" | "code-review";
  // The review's number.
  review: number;
  todoId?: never;
  document?: never;
} | {
  type: "voice-briefing";
  // What the engine said of the briefing, and the briefing as it stands with it.
  phase: "created" | "sounding" | "ended" | "changed";
  voice: VoiceBriefing;
  todoId?: never;
  document?: never;
  review?: never;
} | {
  type: "voice-briefings-stopped";
  // The room whose briefings were stopped, or null for every room's; the event's `chatId` is 0 either way.
  stoppedRoom: number | null;
  // The briefings the stop ended.
  briefingIds: number[];
  todoId?: never;
  document?: never;
  review?: never;
} | {
  type: "live-voice";
  briefingId: number;
  phase: LiveVoicePhase;
  todoId?: never;
  document?: never;
  review?: never;
} | {
  type: "agency-run";
  // The agent the run or the session is of, and the run where the event names one; null where it names none.
  agent: string | null;
  run: string | null;
  todoId?: never;
  document?: never;
  review?: never;
} | {
  type: Exclude<BotEventType, "todo" | "worker-run" | "todo-talk" | "document-talk" | "document-translation" | "code-review-talk" | "code-review" | "agency-run" | "voice-briefing" | "voice-briefings-stopped" | "live-voice">;
  todoId?: never;
  document?: never;
  review?: never;
});

// What a running round says of itself. Only what the stream actually carries: the output count
// is absent because the stream's own is a placeholder until the run ends.
// One thing a running round has done, as the bot publishes it: what it was handed before it began,
// and each tool it has called since. The kind and the name are the log line's own, so the room's
// block reads them with the same look the agent's own page reads a line with.
export interface RunAction {
  kind: "context" | "tool";
  name: string | null;
  // How a call shows its tool, where the log line it was read off says it; a call read off the bot's live
  // picture says nothing, and is shown by its name and its tool's declared icon.
  tool?: AgentLogTool | null;
  text: string;
  // How a call ended, once its result came back, and null while it is still out. On what was
  // handed over, whether a reference document went in full or as an already-loaded mark.
  state: "succeeded" | "failed" | AgentLogContextState | null;
}

// A line a running round wrote and then went on working, shown as its words in progress: the words, run into one
// line and redacted by the bot, and how many actions the round had made, those dropped counted, when the call it led
// to was made.
export interface SaidLine {
  text: string;
  before: number;
}

export interface RunProgress {
  phase: "thinking" | "writing" | "tool" | "waiting";
  tool: string | null;
  thinkingTokens: number | null;
  contextTokens: number | null;
  cacheReadTokens: number | null;
  // The message the last request answered with.
  requestId: string | null;
  // What the round's requests have reported so far, each added once; null before the first.
  spent: { inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number } | null;
  // An estimate, from their length, of the tokens the round's answer and tool calls have taken.
  writtenTokens: number | null;
  // What the round has done so far, oldest first and bounded, with how many fell off the front.
  actions: RunAction[];
  droppedActions: number;
  droppedContext: number;
  // What the round says of itself now: the one line of the stage it is at, and empty once nothing is being said;
  // a bot that tells none leaves it out.
  said?: SaidLine[];
  // The last thinking block the round's run wrote, redacted and cut by the bot, on a round whose picture carries one.
  thinking?: string | null;
  // The Job the round waits on, in the waiting phase alone.
  waitingFor?: EngineHold | null;
  // What the agency holds the round's program back for, as its own reason code (`server-concurrency` among them), in
  // whatever the phase, since the program may already be at work; null or absent where nothing holds it.
  waitingOn?: string | null;
}

// One gate run as the archive kept it: the verdict is what it ended with, and no detail is
// read here — no screen of what runs shows anything anyone said.
export interface GateRunRecord {
  id: number;
  agent: string;
  chatId: number;
  messageId: ExactMessageId | null;
  verdict: string;
  ms: number | null;
  at: number;
}

export interface RunnerRecord {
  id: number;
  agent: string;
  // The systemd unit the run ran in, which is the name its log lines are kept under.
  unit: string;
  chatId: number;
  depth: string | null;
  capSeconds: number | null;
  startedAt: number;
  finishedAt: number | null;
  outcome: string | null;
}
