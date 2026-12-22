// The shapes the console's server and its screens share. A shape another unit answers with is written here
// as that unit's document states it, since the console reads every unit over HTTP and imports none of their
// code (docs/boundary.md, 「Calls the console makes」). Each screen's group adds the shapes it reads.

import type { PushKind } from "./config";
import type { DeployStage, DeployStep, DeployStepAhead, DeployStepUnderWay } from "./deploy-progress";
import type { DraftSummary } from "./drafting";
import type { NoteStrand } from "./raised-from";

// bmo-job's shapes (bmo-job's `docs/api.md`).

/** What the deployment's hold says of itself, for every screen and every fact that shows it. */
// A machine's hardware as the monitor screen reads it, stated once in the module that holds it.
export type {
  BoardView, ChipView, ClusterView, CoreView, CpuView, DieView, FanView, GpuView, HardwareCpuLimitChanged, HardwareTrackingChanged,
  HardwareView, HistoryBand, HistoryRange, HistorySpan, LiveRange, MachineHardware, MemoryView, MonitorNode, NodeOwnership,
  NodeOwnershipChange, PartView, SensorView, ServicesView, StorageKind, StorageView, VolumeView
} from "./hardware";

export interface DeployHold {
  /** When the hold was taken, in seconds. */
  since: number;
  /** When the deployment gives up waiting and lets it go, in seconds. */
  until: number;
  /** The commits that wait to go live, with their items. */
  commits: { commit: string; todoId: number | null }[];
  /**
   * What those commits take away that a process loaded before them may still name; null where it could
   * not be read.
   */
  breaks: string[] | null;
  /** The jobs at work it waits for, one line each with why, as of its last look; null where they could not be read. */
  waitingOn: string[] | null;
  /** The items of the jobs it waits for, as of its last look; null where they could not be read. */
  waitingFor: number[] | null;
  /** The jobs at work it does not wait for, one line each with why, as of its last look. */
  passing: string[];
}

/** What a job waits on: a unit by its name, or a process by its id. */
export type WaitTarget = { kind: "unit"; name: string } | { kind: "pid"; pid: number };

/** A stopped work order's place in its worker's queue. */
export interface WorkQueuePlace {
  // Its place to be resumed, a place it is passing to what stands behind it, or set aside.
  state: "resume" | "passed" | "held";
  // Why it has not been resumed yet, in the judgement's own words.
  why: string;
}

/** A stopped work order's stand. */
export interface WorkOrderStop {
  // The first line of what the order stopped for.
  reason: string | null;
  // Null where the order is not first in its worker's queue, or still holds its checkout.
  place: WorkQueuePlace | null;
  failures: number;
}

/** What a task ran on, and whether that changed from what it was planned on. */
/** What the jobs that carried an item say of it, for its run record and its stages (docs/web.md, the TODO modal's state tab). */
export interface ItemRuns {
  // How many jobs ran it, and their time added up in seconds, null before one ended.
  attempts: number;
  seconds: number | null;
  // The provider and model its latest job answered on, as that job's answer line names them.
  ranOn: RanOn | null;
  // The newest plan its latest job laid out with its plan tool.
  plan: { title: string; state: "pending" | "running" | "done" }[];
  // Its latest job, where one ran as a run of its own, as a job line reads it: the agent it ran as and the run to open
  // its log at, when it started and ended, its tool calls and its tokens.
  latest: JobLine | null;
  // Every job that carried it, newest first, each a line whose log opens at the job.
  jobs: ItemJob[];
  // What the runs of the item's jobs say of each stage of its plan (the agency's `docs/api.md`, 「runs」): the
  // figures per numbered stage, the whole over every run, and the send going now. Null where the ledger was not
  // read or nothing ran; numbered stages stay empty where the agency answers no stage on its runs, which is what
  // an older agency leaves the stage lines without.
  figures: ItemFigures | null;
}

// How long a stage ran, how many tool calls it made, and what it spent: summed over every run the item's jobs
// left at that stage. A figure no run reported is null, which reads as none, not nought.
export interface StageFigures {
  // Worked seconds, not the waiting between the runs; the run going now is counted to the read.
  seconds: number;
  tools: number | null;
  spent: TokenSplit | null;
}

// A stage's figures beside the stage number the item's plan and review count from 1.
export interface StageFiguresAt {
  stage: number;
  // How many runs named the stage.
  runs: number;
  figures: StageFigures;
}

// The runs that name no stage, a send run before the agency stamped stages among them: how many, and what they
// worked, which the whole counts and no stage does.
export interface UnstagedFigures {
  runs: number;
  figures: StageFigures;
}

// The whole of an item's work as its runs report it, and where a send stands going.
export interface ItemFigures {
  // Numbered stages, in the plan's order; empty where no run named a stage.
  stages: StageFiguresAt[];
  // Over every run of every job of the item, numbered or not, so the stages' sum meets it where every run named
  // its stage.
  total: StageFigures;
  // Seconds every job waited for a seat before the stages it took up, which the total counts none of.
  waited: number;
  // What of the whole the runs naming no stage hold; null where every run named one, so the stages add up to it.
  unstaged: UnstagedFigures | null;
  // When the reading was made, in epoch seconds: the run going now holds no figures until it ends, so a screen
  // counts its seconds on from here. Null where no send is going; its stage is null where the agency answers no
  // stage on its runs, which is where the seconds go to the whole but to no stage line.
  running: { stage: number | null; from: number } | null;
  readAt: number;
}

// One job that carried an item, as its record reads it: the run it is named by, the agent its lines stand under, how it
// stands, and when it started and ended (epoch seconds).
export interface ItemJob {
  job: number;
  run: string;
  agent: string;
  state: "running" | "ended" | "stopped";
  startedAt: number;
  finishedAt: number | null;
  // Seconds its runs worked and seconds it waited for seats; null where the ledger was not read.
  worked: number | null;
  waited: number | null;
}

export interface RanOn {
  provider: string;
  model: string;
  changed: boolean;
}

// What chose a job's provider and model, the first of four that stands: its item's `model`, its role's forced provider,
// its repository's pin, or its role's order (the agency's `docs/repositories.md`, 「A model an item names」).
export type JobChosenBy = "item" | "forced" | "pin" | "order";

// What the TODO rows name before anything of an item has run (docs/web.md, the TODO panel's section): each worker's own road, and
// the road the running job of each item went out on, both `provider/model` with a registered engine under its model's
// own name, and what chose each running job's road where the agency says.
export interface TodoModelPlan {
  workers: Record<string, string>;
  // Each agent's own road by its name, for an item that names its agent.
  agents: Record<string, string>;
  running: Record<number, string>;
  chosenBy: Record<number, JobChosenBy>;
}

// The agency's shapes (the agency's `docs/api.md`).

/** The providers an agent runs on, one name to each provider the agency carries. */
export const agentProviderNames = ["claude-code", "codex", "openrouter", "registered", "deepseek", "anthropic"] as const;

export type AgentProviderName = (typeof agentProviderNames)[number];

/** What a run's record says it wrote: a note, a memory, a rule, a TODO row or a watch. */
export type RunRecordKind = "note" | "memory" | "rule" | "todo-add" | "todo-append" | "watch";

export interface RunRecord {
  kind: RunRecordKind;
  // What was written, as the call handed it over. Empty where the call carried it some way the reading
  // does not follow.
  text: string;
  // The note, the memory or the TODO row the record landed in, where the call's own answer named it.
  id: number | null;
  // Whether the call set something that wakes the agent: a watch, or a memory written with an event or with
  // a check of its own.
  wakes: boolean;
}

// The shapes of units not yet split, which no screen of this console reads while they are not.

/** The emotion a voice briefing is spoken with, as the voice unit names it. */
export type BriefingEmotion = string;
/** A running item's job in the testbed's queue, as its TODO row's line says it (docs/web.md, the TODO panel's section). */
export interface ItemTestbedTurn {
  itemId: number;
  // The command as the testbed names it.
  command: string;
  // Its place in its lane's line, counted from one; null while it holds a seat.
  place: number | null;
}

export interface RoomSummary {
  chatId: number;
  // The name the room is called by: an agent's private room its agent's own name (docs/web.md, 「An agent's private
  // room stands as its agent」), any other room its title.
  title: string;
  // The registration name of the agent a private room stands as, whose face it wears; none for any other room.
  agent: string | null;
  messageCount: number;
  lastMessageAt: number | null;
  // Whether the room stands in the pinned order the receiver keeps.
  pinned: boolean;
  // Present on a room shared with other servers.
  federated?: boolean;
  // Present on a room a unit holds, whose registration is not removed by itself.
  heldByUnit?: boolean;
}

// The agent a private room stands as: its registration name and the name it answers to in the room.
export interface RoomAgent {
  name: string;
  title: string;
}

// A place in a room's line: when the message was sent, and of those sent in one second the order
// the archive took them in.
export interface ReadPlace {
  sentAt: number;
  order: number;
}

// A message's id exactly as the receiver numbers it: the decimal digits of a signed 64-bit integer, which a
// JavaScript number holds without rounding only up to 2^53 (docs/web.md, 「A message's id」).
export type ExactMessageId = string;

// How far the signed-in reader has read a room: how many of its messages they have not read, the
// first of them, which the room opens at, and the place read to that the count runs from — null
// where the archive keeps no marks (docs/web.md, 「Sidebar」). It is the answer to a room marked read too.
export interface RoomRead {
  unread: number;
  firstUnread: ExactMessageId | null;
  readTo: ReadPlace | null;
}

// A room as the room list hands it to the signed-in reader, with how far they have read it.
export interface ListedRoom extends RoomSummary, RoomRead {
  // Whether the reader may change the room: every room but another account's private room (docs/web.md, 「Access」).
  writable: boolean;
}

// One room as its own read says it, which its screen draws before the room list answers and where the list holds no
// such room (docs/web.md, 「Room screen」).
export interface RoomHead extends Pick<ListedRoom, "title" | "agent" | "writable" | "federated" | "heldByUnit"> {
  // False for a room the receiver keeps off the room list, which carries no read mark there.
  listed: boolean;
  // False for a room of more than one person and one supervisor, which the room screen treats as a group.
  oneToOne: boolean;
}

// Whose picture a stored file is. A room and a person can carry the same number, so the kind
// stands beside it wherever one is asked for.
export type AvatarKind = "room" | "person";

// One subject's profile picture, as the console asks for it. The address carries the moment the
// picture was received, so a browser keeps what it holds until the picture itself changes.
export interface AvatarRef {
  kind: AvatarKind;
  id: number;
  url: string;
}

// One picture the receiver keeps, as its list answers it: whose it is, when it was taken, and whether the standing
// picture is the one set in the console rather than one a chat service handed over.
export interface KeptPicture {
  kind: AvatarKind;
  id: number;
  takenAt: number;
  set: boolean;
}

// The photo a console user registered, which every number of their account wears: the account it is kept under by the
// account service, the moment it was set, and the one number of the account its address names, the lowest, so the
// browser holds one copy however many numbers wear it (docs/web.md, 「Profile photos」).
export interface WornPicture {
  account: number;
  setAt: number;
  number: number;
}

// A chat agent's face as the console answers it, by the agent's name (docs/web.md, 「Profile photos」): the address of
// the picture set for the agent in the console, none where none is set, since nothing else is the agent's face; and
// whether the receiver names a number its words stand under, which such a picture is kept under.
export interface AgentFace {
  name: string;
  picture: string | null;
  numbered: boolean;
}

export interface MessageAttachment {
  id: number;
  kind: "audio" | "video" | "animation" | "document" | "sticker";
  name: string;
  bytes: number | null;
  type: string | null;
  available: boolean;
  // A file not yet received that is still on its way, as against one that will not arrive.
  awaiting?: boolean;
  // The shape a video or an animation stands in, where the chat service said what it was.
  shape?: MediaShape;
  // On a kept document, the type its name implies, as the receiver serves its file: a document a browser cannot play
  // is a video or a sound all the same where its name says so.
  impliedType?: string | null;
}

// A picture's, a video's or an animation's width and height, in its own pixels.
export interface MediaShape {
  width: number;
  height: number;
}

export interface TelegramExpression {
  offset: number;
  length: number;
  attachment: MessageAttachment;
}

// The formatting a Telegram message's words were sent with, read off the entities of the metadata it arrived
// with and placed on the same base as the expressions, so its offset runs from the head of the words the row
// stands. Kinds overlap and nest as the chat sent them; only the address of a text link and the language of a
// pre ride on the kind.
export type TelegramFormatKind = "bold" | "italic" | "underline" | "strikethrough" | "spoiler" | "code" | "pre" | "link" | "quote" | "expandable_quote";

export interface TelegramFormat {
  offset: number;
  length: number;
  kind: TelegramFormatKind;
  // The address a text link opens, taken for the row only when it is a web address.
  url?: string;
  // The language a pre's fence named.
  language?: string;
}

// A button a Telegram message attached under its words, in the order its buttons stood: its words and the address it
// opens. The row carries only a button whose words are not empty and whose address is a web address.
export interface TelegramButton {
  text: string;
  url: string;
}

// What a message's words stand under: the custom emoji and the formatting entities read off its metadata, in
// the coordinates of the words as the archive holds them.
export interface TelegramWords {
  expressions: TelegramExpression[];
  formats: TelegramFormat[];
}

// Where a room given another number is now, as the console's own route answers it (docs/web.md, 「A room given another
// number」).
export interface MovedRoom {
  // The room's number now.
  chatId: number;
  // The asked message's id there, or null where none was asked.
  messageId: ExactMessageId | null;
}

// What a message stands of another (docs/web.md, the room screen's sections on reply quotes and quoting passages):
// the whole of it where the message answers it, or a passage chosen from it where the message quotes one. One shape
// serves both, so the room's quote card reads either without caring which wrote it. A whole reply carries what the
// answered message carried — a kept picture, and the first file it kept — for a small preview of it.
export interface Quote {
  messageId: ExactMessageId;
  // What of the message the quote is: all of it, or a passage chosen from it.
  scope: "message" | "passage";
  // Who said the quoted message; null where nothing names them.
  senderName: string | null;
  // The phrase the quote stands: a whole reply's message words, or the passage chosen from them.
  text: string;
  // The whole text of the quoted message where the quote is a passage of it; absent on a whole reply.
  sourceText?: string;
  // The line naming the message a passage's send wrote, as its pack writes it; absent on a whole reply.
  source?: string;
  // The phrase of the quoted message the source line names it by, where the line carries one; absent on a whole reply
  // and on a line of the older shape that names only the id.
  sourcePhrase?: string;
  // The words put on a passage; empty where none were. Absent on a whole reply.
  note?: string;
  pictured?: boolean;
  // Whether that picture is the sticker the answered message was sent as rather than a photo.
  sticker?: boolean;
  attachment?: MessageAttachment | null;
}

// The room's situation note as the round that judged a message read it (the receiver's `docs/instruction.md`): the note's
// text, and whether that round wrote it afresh.
export interface Situation {
  text: string;
  changed: boolean;
}

// The agents answering a room, by their own registration names (the receiver's `docs/api.md`, `GET
// /rooms/{roomId}/answerers`): the default answerer, the room's voice and every agent standing in the room.
export interface RoomAnswerers {
  default: string;
  voice: string | null;
  agents: { name: string }[];
}

// A room's situation note as it stands, with when it last changed (epoch milliseconds), both null where the room has no
// note yet.
export interface RoomSituation {
  text: string | null;
  updatedAt: number | null;
}

// Where a forwarded message came from, as the record marks it (the receiver's `docs/api.md`, 「Messages」): the room, the
// message and who said it there.
export interface ForwardedFrom {
  room: number;
  messageId: ExactMessageId;
  senderName: string;
}

// A place a message shares: where it is, whether its sender goes on sharing where they are, and the name and the
// address of a place its chat service names.
export interface MessagePlace {
  latitude: number;
  longitude: number;
  live: boolean;
  title?: string | null;
  address?: string | null;
}

export interface ArchivedMessage {
  chatId: number;
  messageId: ExactMessageId;
  senderId: number | null;
  senderName: string;
  // The console account the number that said this stands under, as `a<account>`, absent where the account service
  // links the number to none. A person who speaks from several chat services is one of these, and the room's line
  // groups, names and colours by it rather than by the number (docs/web.md, 「Profile photos」).
  personKey?: string;
  sentAt: number;
  text: string;
  // Whether the message was said aloud in a live talk.
  live?: boolean;
  imagePath: string | null;
  // The place the message shares, which its row stands as a card in place of its words; absent where it shares none.
  place?: MessagePlace;
  // How many pictures the message carries, where it carries more than one: a send of several files is one
  // message, its pictures served by their place in it.
  pictureCount?: number;
  // The kept picture's shape, as the console's server read it from the head of its file; absent where none was read.
  imageShape?: MediaShape;
  replyToMessageId: ExactMessageId | null;
  // The answered message as a reply shows it, when this message is a reply.
  replyQuote?: Quote | null;
  // Where this message was forwarded from, on a message the record kept as a forward; absent on every other.
  forwardedFrom?: ForwardedFrom | null;
  // The room's situation note as the round that judged this message read it; absent where no round judged it under one.
  situation?: Situation | null;
  // What a voice note was heard as: the words, how long the recording ran in seconds, and whether it was heard
  // (`heard`) or could not be (`failed`). Null on any other message and, for the words, on one that could not be heard.
  transcript?: string | null;
  voiceSeconds?: number | null;
  voiceState?: string | null;
  // Who a live talk's voice sounded like when it was not the sender, by the shown name of the account whose voice it
  // matched, or, among several voices, the number of a voice nobody registered; null on any other message. Neither is
  // the sender: the message stands under the account that sent the recording.
  heardSpeaker?: string | null;
  heardUnknown?: number | null;
  attachments?: MessageAttachment[];
  expressions?: TelegramExpression[];
  // The formatting entities its words were sent with, on the same base as the expressions; absent where none
  // were read, which draws the words as they were before formatting was read.
  formats?: TelegramFormat[];
  // The buttons its message attached under its words, each a web address with its words; absent where it carried
  // none.
  buttons?: TelegramButton[];
  // Whether an agent wrote this message, whichever supervisor it is: the mark the receiver kept on the line when it
  // filed it, never a reading of its number; a screen draws an agent's answer by it rather than by any name. Absent
  // where the server did not say, which a screen reads as a person's words.
  agent?: boolean;
  // The registration name of the agent whose words these are, as the receiver kept it on the line, whichever account
  // it went out in, the owner's own among them; absent on a person's words.
  voicedBy?: string;
  // The same agent, so its row wears that agent's face; absent on a person's words.
  speaker?: string;
  // What the agent whose words these are (`voicedBy`, else `speaker`) is called, as the agency holds its label: the
  // name its row stands under for every reader, whatever sections they hold. Absent where the agency gives no label.
  speakerLabel?: string;
  // Whether the bot sent this message as the service rather than as the chat agent — a system notice, which a
  // screen stands as a system line rather than an answer. Absent where the server did not say.
  notice?: boolean;
  // Whether the receiver's record holds the message under the thinking kind: an agent's line that is no answer, which
  // a screen stands under its own label. Absent on every other message.
  thinking?: boolean;
  // Whether the receiver's record holds the message under the sticker kind, so a picture it kept is the sticker it
  // was sent as rather than a photo. Absent on every other message.
  sticker?: boolean;
  // The emoji the sticker a message is was sent for, as its chat service named it; absent on every other message.
  stickerEmoji?: string;
  // How long the room waited for this answer, in whole seconds, on messages an agent answered with.
  // Null for everything anybody else said, and for an answer the archive holds no measurement
  // of.
  answerSeconds?: number | null;
  // The round of the chat agent's session this message answered in, on a message it sent in one.
  round?: string | null;
  // The album a picture went out in, named by the number of the album's first picture, on every
  // picture of a send of several; null on everything else.
  album?: ExactMessageId | null;
  // What that round cost, on the last message the round sent and on no other.
  spend?: RoundSpend | null;
  // How the round's instruction pipeline made its answer, on that same last message: a summary of the round's log,
  // read with the page.
  drafts?: DraftSummary | null;
  // Where what the round did is kept, on that same last message: the room opens it from here and
  // the lines themselves are read out of the log when it does.
  actions?: RunActionsRef | null;
  // The voice briefing that speaks this line, where one was asked for it.
  briefing?: MessageBriefing | null;
  // On a voice briefing that speaks a line standing in the room, that line: the room stands the
  // voice on it rather than as a row of its own.
  briefs?: ExactMessageId | null;
  // On a summary whose round has not sent its line yet: the room stands it as no row until the
  // round ends, on the line it is tied to or as its own row where the round sent none.
  awaitsLine?: boolean;
  // What the room's record keeps done to the message (the receiver's docs/messages.md, 「What an agent can send
  // back」): when it was edited, deleted and pinned, in unix seconds, null where it was not, and its reactions.
  editedAt?: number | null;
  deletedAt?: number | null;
  pinnedAt?: number | null;
  reactions?: MessageReaction[];
  // The chat services a message said on this side did not go to, each with why; none on any other message.
  undelivered?: NotCarried[];
  // How many people other than its sender read it, as its chat services told; absent where none told.
  readCount?: number;
}

// One chat service that did not take a message or an act on one (the receiver's `docs/api.md`, 「Messages」): its key,
// empty where no chat service carries the room, the way it did not go, the refusal's code where the service gave one,
// and the files of the message it did not take, each named and measured where the receiver knows it.
export interface NotCarried {
  provider: string;
  reason: string;
  code?: string | null;
  files?: UnsentFile[];
  // On a message's `undelivered` alone: tried again soon, being sent now, or held for its writer.
  state?: "waiting" | "sending" | "held";
  // The send got no answer, so the service may hold the message all the same.
  unsure?: boolean;
  // Its writer may send it again.
  resend?: boolean;
}

// One file of a message a chat service did not take: the name its writer gave it and its size in bytes where it
// is known. No bound of the service's stands here, since no service tells the console's server what it holds a
// file to; the code says a size was the reason.
export interface UnsentFile {
  name: string;
  bytes?: number | null;
}

// One reaction on a message: its emoji, who put it there, an agent's name or a person's number, and the name the
// receiver says that person last went by, null for an agent and for a person it names none.
export interface MessageReaction {
  emoji: string;
  by: string;
  name: string | null;
}

// A line's full reading (docs/web.md, the room screen's chips): nothing made yet, being made, there to play, failed
// to be made, or stopped before it stood and to be asked for again. Once it is there, where its sound is served from — the voice message it went out as,
// for a line read out before readings were kept, or the reading kept on the line — and that sound.
export interface MessageBriefing {
  state: "idle" | "making" | "ready" | "failed" | "stopped";
  source: "voice" | "kept" | null;
  voiceMessageId: ExactMessageId | null;
  sound: MessageAttachment | null;
  // The voice engine's briefing the line's full reading is, where one was asked for.
  briefingId?: number | null;
}

// One briefing as the voice engine keeps it (its `docs/boundary-api.md`, 「Briefings」): the room and the line it
// speaks — none while a summary awaits its line — whether it is a line's summary, its full reading or words an
// agent says in its own voice, its title,
// where it stands, how long it runs, whether a listener plays it by itself, the voice message an old one went out
// as, whether the engine spoke it, and when it ended, in epoch milliseconds.
export interface VoiceBriefing {
  id: number;
  chatId: number;
  messageId: ExactMessageId | null;
  kind: "summary" | "full" | "speech";
  title: string | null;
  state: "waiting" | "done" | "failed" | "stopped";
  durationMs: number | null;
  plays: boolean;
  voiceMessageId: ExactMessageId | null;
  spoken: boolean;
  // When its first sound stood, in epoch milliseconds; null until then.
  soundAt: number | null;
  finishedAt: number | null;
}

// A secret the server's store holds, by its name (docs/web.md, 「Organisation settings」, the secret store tab): its
// size and when it last changed. No type of the console carries a secret's value back.
export interface KeptSecret {
  name: string;
  bytes: number;
  changedAt: number;
  // The key of the kind the secret's file reads as, where the store's list reads one.
  kind?: string;
}

// Every secret the store holds, in the order of their names.
export interface SecretList {
  secrets: KeptSecret[];
}

// The voice briefing's one switch, the receiver's: whether anything is spoken at all. A briefing it speaks plays as
// it arrives, so nothing else stands beside it.
export interface BriefingSwitches {
  on: boolean;
}

// A word the transcriber mishears, what was said instead, and how many hearings the row has corrected, as the voice
// engine keeps it (docs/web.md, 「Settings」, the hearing section).
export interface HearingCorrection {
  heard: string;
  meant: string;
  hitCount: number;
}

// What asking for a line's full reading answered: being made, or there already, and the briefing it is — none yet
// while the room's agent writes the script it is spoken from, the engine's stream then naming it as it is taken in.
export interface BriefingReading {
  state: "making" | "ready";
  briefingId: number | null;
}

// A finished round's own actions, as a message points at them: the agent whose log holds the run,
// the run its lines stand under, and how many documents it was handed and calls it made — enough for
// the room to stand a chip for each without reading a single line of the log — beside what the
// round wrote down, which is carried whole.
export interface RunActionsRef {
  agent: string;
  // Every run of the round by the name its log lines are kept under: its own send, then each send its instruction
  // pipeline asked the same session.
  runs: string[];
  documents: number;
  // The reference documents the send went on holding from earlier in its session, which went as a
  // one-line mark: listed with the rest, but not counted among what it was handed.
  held: number;
  tools: number;
  // The calls among them that read from the brain.
  brain: number;
  records: RunRecord[];
}

// What a run, or a set of runs, reported spending: each kind added over the runs that reported
// it, and how many runs did and did not report. A run that reported nothing adds nothing to the
// kinds; it is counted as unmeasured instead, so its share is never read as nought.
export interface SpendFigure {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  measured: number;
  unmeasured: number;
}

// What one answer cost: every run of the round that produced it, added up, and the runs
// themselves in the order they ran; and how full the answering session's context window stood once
// the last of its runs that reported it ended, as a share of it, or null where none did.
export interface RoundSpend extends SpendFigure {
  roads: RunRoad[];
  context: number | null;
  // The tokens the session's context held as the last of the round's runs that reported it closed: what each
  // request carried in again, so the cache read over it says how many requests the round made. Absent or null
  // where no run reported it.
  contextTokens?: number | null;
}

/**
 * One road a gate run walked on its way to a verdict: the provider and model it asked, how that
 * road ended, and how long it held the round. A stage that asked the local model, waited out its share and
 * was answered by the Claude line carries two of these, in the order they were walked.
 */
export interface JudgementRoad {
  id: number;
  provider: string;
  model: string;
  outcome: string;
  ms: number;
  // What the road's run spent, where the record carries it; a road written before the figures
  // were kept, or one whose run read none, has none.
  tokens?: TokenSplit | null;
}

// One run a chat round made, the round's own included: which stage it was, the road it took and what
// it spent.
export interface RunRoad extends JudgementRoad {
  stage: string;
}

// A verdict as a room's page carries it: what places it under a message, colours its mark and names its round, and
// nothing only its card stands (docs/web.md, 「The first frame waits on the messages alone」).
export interface JudgementMark {
  id: number;
  chatId: number;
  messageId: ExactMessageId | null;
  stage: string;
  verdict: string;
  createdAt: number;
  // The round of the chat agent's session the decision was made in, where the record names one.
  round?: string | null;
}

// A verdict whole, as an answer's opened record reads it and the live stream announces it.
export interface Judgement extends JudgementMark {
  detail: string | null;
  // How long the stage took, where the record carries it. A judgement announced by the live
  // stream carries neither this nor its roads: both are read from the archive.
  ms?: number | null;
  roads?: JudgementRoad[];
  // What opened that round and what its gates were offered, where either was read.
  opening?: RoundOpening;
  // What a picker's or the matcher's model was asked of its candidates, each line exactly as the model read it and
  // its answer, null where the answer was not read; none on every other judgement.
  lines?: JudgementLine[];
}

// One line a gate's model read of a candidate, and what it answered of it.
export interface JudgementLine {
  line: string;
  answer: string | null;
}

// One quiet instruction a round settled, without its text (docs/web.md, the room screen's judgements). Its sort is the
// word its producer named it by, and none where it named none.
export interface RoundInstruction {
  id: number;
  sort: string | null;
  summary: string;
  createdAt: number;
}

// One gate's row of the offers record: how many candidates its libraries held, how many it was
// asked about, what each rule kept, and the rules a candidate could be kept by where fewer than all
// of them could.
export interface GateOfferRecord {
  stage: string;
  held: number;
  asked: number;
  kept: KeptCounts;
  capped: number;
  rules: string[] | null;
}

// How many candidates each of a gate's rules kept, as the gate's offers record counts them: by an item number the
// round named, by a keyword, by a word, by a person and by recency.
export interface KeptCounts {
  item: number;
  keyword: number;
  word: number;
  person: number;
  recent: number;
}

// What one round settled and was offered: its quiet instructions as the receiver reads them, and its offers
// record as the gate hands it with each of the round's verdicts.
export interface RoundOpening {
  instructions: RoundInstruction[];
  offers: GateOfferRecord[];
}

// The four kinds of token a run reports, as a window's rows add them up. Null is not nought: it
// says the rows this was read from were written before the kinds were kept apart, and nothing at
// all is known about how the traffic divided.
export interface TokenSplit {
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
}

export interface ControlStatus {
  reachable: boolean;
  // The owner's own private chat, as the bot names it. A screen knows whose room it is
  // standing in by this, and nothing but this; a bot that does not answer leaves it null.
  ownerChatId: number | null;
}

// One of the things an item's runs spent their time on, with the figures added up across every
// run of that item: a phase of the run, a tool it called, a co-worker it opened. The kind is
// what keeps the two levels apart — the phases divide the whole of the item's time between them
// and everything else happened inside one of them — so nothing may add a phase to a tool.
//
// The name is the CLI's own and is read out through the span vocabulary rather than shown as it
// stands. What a job spent is no length of time and is not one of these; it is read where an
// item's cost is read.
export interface TodoSpan {
  kind: "phase" | "tool" | "agent";
  name: string;
  seconds: number;
  // How many calls the seconds are added over — a tool called two hundred times is one of
  // these — and the tokens whoever stated them stated, which for a Claude Workflow branch is its own
  // figure and for everything else is nothing measured.
  times: number;
  tokens: number | null;
}

// One report bmo-job keeps of an item: what the one doing it told of it, as its kind — the closing account, an
// account on the way, or why the item waits — the words whole, who wrote them, and when, in unix seconds.
export interface TodoReport {
  id: number;
  kind: "final" | "progress" | "held";
  body: string;
  actor: string;
  at: number;
}

// One entry of an item's review as bmo-job keeps it: its kind, the stage it is about (null for the work whole) and
// the round, the words whole, who wrote them, the check a question, rejection or pass was on, and when, in unix
// seconds. The kinds are the ones bmo-job answers today (`docs/api.md`, 「Reviews」); an entry of a kind it learns
// afterwards still reaches the screen, which reads it by the name it arrived with.
export interface TodoReview {
  id: number;
  kind: "opened" | "report" | "question" | "answer" | "rejection" | "correction" | "pass" | "escalation" | "ruling" | "accepted";
  stage: number | null;
  round: number;
  body: string;
  actor: string;
  check: string | null;
  // The job whose work the entry examines, as the agency names it in the entry's reference; null where it names none.
  job: number | null;
  at: number;
}

// One commit an item's close merged and left waiting for its repository's batch deployment, with that repository as
// the record of closes names it, or none where the change was closed in one repository that named none. The commit
// is none where the close named none.
export interface WaitingCommit {
  repository: string | null;
  commit: string | null;
}

// One thing a job's own wait stands on: a round of background work its program left running, or a shell command its
// send holds open. `kind` is the agency's word for what it is (`subagent`, `workflow`, `shell` and the rest of the
// kinds it writes down), `description` the words the program launched it with and `command` the command line itself,
// each the machine's own text rather than anybody's UI words. `since` is when it began, in epoch milliseconds;
// `lastWroteAt` when its log last grew, `passed` and `failed` how far its runner says it has come — each null where
// the thing says nothing of its own, since a run that prints no summary line is no run with nothing failing.
export interface JobWaitItem {
  id: string | null;
  kind: string;
  description: string | null;
  command: string | null;
  since: number;
  lastWroteAt: number | null;
  passed: number | null;
  failed: number | null;
}

// What a job under way waits on, as the agency answers it (its `docs/api.md`, 「assignments and jobs」 and 「item
// states」): the kind of wait under `for`, the moment it began under `since`, the kind's own value under the key that
// names it, and each thing it stands on under `waits`. Every key stands in every answer, null or empty where the kind
// names nothing beside it, so a screen reads one shape of every wait. `resting` is told for the two kinds read of the
// machine's send: `true` while its round rests on work its program left behind, `false` while its send itself holds
// commands open. A short shell command is answered no wait at all: the agency tells one only once the oldest of them
// has stood as long as its `command_wait_seconds` asks.
export type JobWaitKind =
  | "background-work"
  | "command"
  | "answer"
  | "seat"
  | "road"
  | "card"
  | "supply"
  | "checkout"
  | "review";

export interface JobWait {
  for: JobWaitKind;
  since: number | null;
  resting: boolean | null;
  // The agent, or the role where none was named, whose seat a `seat` wait waits for.
  seat: string | null;
  // The repository whose checkout a `checkout` wait waits to be let go.
  checkout: string | null;
  // The card service a `card` wait waits on.
  service: string | null;
  // The question an `answer` wait waits an answer to.
  question: number | null;
  // Whether the job gave its checkout up while that question waits.
  parked: boolean | null;
  // The check a `review` wait stands at, the report being before its orderer for it, and the orderer it stands before.
  check: string | null;
  orderer: string | null;
  // The send a `review` wait with no check owes of its own, `close` or `live`.
  owes: "close" | "live" | null;
  waits: JobWaitItem[];
}

// A job whose send has made no progress for the stall span while it still works: `since` is the moment the span began,
// in epoch milliseconds (the agency's `docs/api.md`, 「item states」).
export interface JobStalled {
  since: number;
}

// A job whose send keeps running the same check over a checkout that did not change, and keeps failing it: the command,
// how many runs failed that way, how many cases the last run failed where it said, the moment the first of them ended
// and the moment the checkout last changed, each in epoch milliseconds.
export interface JobLooping {
  command: string;
  runs: number;
  failed: number | null;
  since: number;
  changedAt: number;
}

// What one item was set to wait on, as the agency read it off the item's two labels (its `docs/api.md`,
// 「item states」): `named` and `reason` are the orderer's own words carried whole, and `parts` is that named thing
// read part by part, in the order the label wrote it. An agency that answers no list leaves `parts` out, which a
// screen reads as a wait it can only give the reason for.
export interface ItemWait {
  named: string | null;
  reason: string | null;
  parts?: WaitPart[];
}

// One part of what an item was set to wait on: `kind` is the form its words are written in, and the value of that
// form stands under the key it names (`item`, `seat`, `at`). The agency answers only the keys of a part's own form,
// so every other key may be missing as well as null, and a reader takes none of them as present. `raw` is the part as the label
// holds it, and `come` whether that thing has come: null where the agency could not tell, where the form is unknown,
// or where the seat whose own ask carried the wait could not be read.
export interface WaitPart {
  kind: "item-end" | "item-deploy" | "seat" | "moment" | "unknown";
  item?: number | null;
  seat?: string | null;
  at?: number | null;
  raw: string;
  come: boolean | null;
}

// An item another item's wait names, read as far as this console reached: its title, none where the job service
// holds no such item, and where it stands, in the agency's own code. The console's one reading of a wait's words
// (`#shared/queue-standing`) takes these beside the parts and says an item it never reached as what it is.
export interface WaitedItem {
  item: number;
  title: string | null;
  state: ItemPlaceState;
}

// Where an item stands on its whole road, as the agency answers it (its `docs/api.md`, 「item states」): the one
// reading a screen takes an item's place from, so the list, an item's page and a job's page cannot say different
// things about it. The answer is no sentence of anybody's language: `state` is a code and the rest are the facts of
// that code, each null or empty where the state names none, so a screen reads the same keys of every row.
export interface ItemPlace {
  item: number;
  // The place the item is at, one of the codes below. `unread` is the agency's own code for having read nothing that
  // decides an item's place, which is what an item is answered where the console reaches no agency or the agency
  // answers no row for it.
  state: ItemPlaceState;
  // The job of the item under way, where one stands and the place is the job's, the close's or a report going out.
  job: number | null;
  // The stage of the plan that job runs, counted from 1; none while its final report is taken or it runs no plan.
  stage: number | null;
  // How many stages that plan holds; none where the job runs no plan of stages.
  stages: number | null;
  // The stage of the plan that first works on the live system; none where the plan marks none.
  liveStage: number | null;
  // What a review under way waits on: `close` or `live`; none at any other moment of the review.
  reviewWaits: "close" | "live" | null;
  // The repository whose deployment the row waits for, and the commit it stands on.
  repository: string | null;
  commit: string | null;
  // Every commit of the change not live yet, in the order the change goes live.
  waitingCommits: WaitingCommit[];
  // What the item waits on and why, as whoever ordered it wrote it: the thing a `wait` named and the reason left
  // under `waiting-why`, both the orderer's own words, beside that named thing read part by part. An item waiting on
  // nothing answers neither, and a wait's words are made from these parts (`#shared/queue-standing`), never by
  // reading the named thing's own words again.
  wait: ItemWait | null;
  // Why an item in the queue with no job of it under way waits, answered beside `waiting` alone: one code the
  // console has fixed words for, kept on the item at the moment a job's end was delivered or a hold taken off, and
  // derived of its last ended job where no label stands (the agency's `docs/api.md`, 「item states」). Null at every
  // other place and where nothing of the item holds a reason.
  waitReason: string | null;
  // What the job of it under way waits on, and null where it waits on nothing or where the row names no job of the
  // item. The same answer `GET /jobs` gives beside the job, so a row, an item's page and an agent's row say one wait in
  // one way (`#shared/job-wait`).
  jobWaiting: JobWait | null;
  // Whether the job's send stands without progress, and whether it keeps failing the same check over a checkout that
  // did not change; each null where the mark does not stand.
  jobStalled: JobStalled | null;
  jobLooping: JobLooping | null;
  // Whose hold is what says the item's place, where a hold says one.
  heldBy: string | null;
  // The moment that place was reached, in epoch milliseconds, where the reading holds one.
  at: number | null;
}

// The places the agency answers, each in its own code (its `docs/api.md`, 「item states」). The words a person reads
// are the console's, one for every code of this list, in each language of its pack (docs/web.md, the TODO panel's
// section).
export type ItemPlaceState =
  | "unread"
  | "dropped"
  | "merged"
  | "reporting"
  | "done"
  | "stopping"
  | "held"
  | "awaiting-approval"
  | "closing"
  | "awaiting-deploy"
  | "deploying"
  | "waiting-seat"
  | "waiting-model"
  | "starting"
  | "reviewing"
  | "checking-live"
  | "working"
  | "waiting";

// One thing said in the conversation an item was asked in: who wrote it, when they wrote it (epoch seconds) and
// the words as they were said.
export interface TodoWord {
  who: string;
  at: number;
  text: string;
}

// One piece of work the owner is owed, as bmo-job keeps it. An item says three things of itself — the words it was
// asked in, what stands around the work and what the work is to reach — and each travels with its row.
export interface TodoItem {
  id: number;
  title: string;
  // The item's brief: the one text of a row raised before the three below were fields, in the original a job
  // reads. Empty on a row raised after, which writes no brief.
  instruction: string;
  // What the work is to reach, in the language the asker used. Null only on a row raised before the three were
  // fields, whose text is its brief (bmo-job's docs/api.md, 「Its three texts」).
  goal: string | null;
  // What stands around the work; null where the item carries no background.
  background: string | null;
  // The words the item was asked in, copied as they were said, in the order the item holds them; empty where the
  // filer had none to copy.
  conversation: TodoWord[];
  requester: string;
  requesterId: number | null;
  chatId: number | null;
  // Whether an approver's approval stands on it, and, below, whether the chat agent recommended it, which moves
  // nothing; neither says whether it still waits on the owner.
  approved: boolean;
  // Whether the item waits on the owner's approval: its state is `draft`, which is the job service's one word on it.
  // An item past it carries no approval where it opened by itself under an unattended label.
  awaitingApproval: boolean;
  recommended: boolean;
  done: boolean;
  // The queue's order, the lowest first and a negative number allowed.
  priority: number;
  // The item's place among the items of its own priority, the lowest first, what bmo-job orders a queue by
  // beside its priority and its number. The board is drawn in that order, which is the order the agency's free
  // seats ask for work in.
  position: number;
  status: string;
  // Why a dropped item was dropped, the note its drop was made with; null for every other row, and for a drop that
  // carried none.
  dropReason: string | null;
  // The model the item names its work for, its `model` label: the launch seats its job on whichever agent of its role
  // running that model is free, unless `agent` names one (the agency's docs/repositories.md, 「An agent an item
  // names」). Null where it names none or `auto`.
  model: string | null;
  // The agent the item names its work for, its `agent` label, which stands over `model`; null where it names none.
  agent: string | null;
  // The role whose agents a `model` label is taken among, its `role` label; null or absent where it names none and the
  // role is the one its job runs as.
  role?: string | null;
  // The agent the job under way for this item runs on, the agency's job `agentName`: what launched it, which a change
  // of the item's label never moves. Null or absent where no job of it is under way.
  jobAgent?: string | null;
  // The seat of each stage of the plan the job of the item's place runs, in the plan's order, null for one the agency
  // answered no seat. Empty or absent where that job is not under way or the agency answers no seats.
  jobStageSeats?: (JobStageSeat | null)[];
  // The provider and model the item's work last went out on, which `model` — `auto` above all — does
  // not say: a co-work item's own line as its order keeps it, any other item's latest run. Null until a
  // run of it has gone out (bmo-job's docs/work-orders.md 「The model a step ran on」).
  ranOn: RanOn | null;
  // Which worker is to do this work, and so which checkout it will be done in. It is an
  // assignment and not a record: the queue reads it to decide whose turn the item is, and the
  // job is launched on the worker it names. Null is unassigned, which is host work in an empty work folder.
  worker: string | null;
  // How many times this item has been run. One run needs no saying; more than one is what makes
  // a row read as an attempt of this item rather than as a thing of its own.
  attempts: number;
  // Where the item's stopped work order stands — what it stopped for, its place at the head of its
  // worker's queue and why it is not resumed yet, the failures counted — as the bot left it on the
  // order. Null where no order of the item is stopped.
  stopped: WorkOrderStop | null;
  // What the item's work order is standing on while it holds its worker's checkout, in the words
  // the bot's runner wrote there. Null where no order of the item holds one or none is waiting.
  holding: string | null;
  // The long wait the job running this item marked for itself (the agency's docs/agent-control.md 「A job's own
  // mark on a long wait」): what it waits on, the one thing whose life says it goes on, and when it
  // expects to be done. Null where no job of the item carries a mark, or its target has gone.
  waiting: { what: string; target: WaitTarget; until: number } | null;
  // Whether a backlog deployment holding the queue is waiting for this item's job to end.
  deployWaits: boolean;
  // Where the item stands on its whole road, as the agency answers it (its `docs/api.md`, 「item states」): the one
  // reading every screen's word for an item is made from this, and nothing of it is worked out here again. Every row
  // the console's server reads carries one, the agency's `unread` where it answered nothing, and the list is drawn
  // all the same. Every word, colour and mark the panel wears for a row, every chip that holds it, and which of its
  // acts stand to be offered are read off this code, beside only the item's own facts — its work order, who set a hold,
  // the item a merge carried its work into: which place a deployment under way carries, that an item its own job holds
  // until its close's commits go live is held by the deployment rather than set aside, and that a hold made while a run
  // of it still goes only winds down, are all in the code the agency answered. What each of its commits stands on while
  // it goes live is not a place and reads from the deployment the title bar stands.
  place: ItemPlace;
  // The items this item's wait names, read as far as the reading that made this row reached them: their titles and
  // where they stand, so a screen says what the item waits for rather than only that it waits. A row carries none
  // where its wait names no item, where it was written down by hand rather than read, or where the read of them
  // failed, and each of those is said as what it is.
  waitingOn?: WaitedItem[];
  // Whether the item's work order is under way, a run of it going or not: what it has in flight —
  // a step waiting for a place included — is what a stop ends.
  orderActive: boolean;
  // How long the work took, in seconds: every job that carried the item added up, because an
  // attempt that failed is time the item cost. Null until a job of it has finished, and a job
  // still running counts as nothing rather than as a figure that grows while it is looked at.
  seconds: number | null;
  // What that time went to, longest first: the phases the item's runs were divided into and
  // everything that happened inside them, whole. Which of them a screen has room for is the
  // screen's own to decide, so nothing is left out on the way here.
  spans: TodoSpan[];
  // What the owner said when they approved it — a remark or a question of their own — and null
  // where they said nothing.
  note: string | null;
  // Every report kept of the item, the closing ones first, the latest of them leading, and the rest after
  // them in the order they were written, and what the work left behind. Both empty on an item nobody has reported on, and on one
  // finished before a closing job was asked for its account.
  reports: TodoReport[];
  // How many times its work was sent back by its review.
  rejections: number;
  unfinished: string | null;
  // Whether that open matter still stands, and the one line saying what makes it no longer outstanding.
  // The note itself is never taken off the row: what is added is when it was resolved and why.
  unfinishedResolvedAt: number | null;
  unfinishedResolution: string | null;
  // When it was set aside, and the line saying why where one was given. Null on everything the
  // queue can still see.
  heldAt: number | null;
  heldReason: string | null;
  // Which kind of setting aside: the owner stopping the work mid-run (a stop), the owner winding it down to be
  // resumed (waiting to resume), the failure count (held for failures), waiting for an item that has not ended
  // (follow), a hold neither the owner nor an item's wait made (check), or null for the owner's plain hold.
  heldKind: "stop" | "pause" | "failure" | "follow" | "check" | null;
  // Its job notices switched off: why, and since when. Null while they are on.
  noticesOff: { reason: string; at: number } | null;
  // The item this one was merged into — its number, its title and when — and null on a row never
  // merged. A merged row waits for that item and is finished with it; the link stays once it is.
  mergedInto: number | null;
  mergedAt: number | null;
  mergedIntoTitle: string | null;
  // The items merged into this one, in number order, with whether each is finished.
  mergedFrom: MergedTodo[];
  createdAt: number;
  doneAt: number | null;
}

// One item merged into another, as the item it was merged into lists it.
export interface MergedTodo {
  id: number;
  title: string;
  done: boolean;
}

// The three lists the panel stands on: what is approved and unfinished, in the owner's order;
// what a room has asked for and the owner has not approved; and what was lately finished, which stays
// in the table as the record of it.
export interface TodoBoard {
  queue: TodoItem[];
  pending: TodoItem[];
  // What the owner has set aside for now. It is out of the queue and out of the requests waiting on
  // them, and it is kept apart rather than mixed in, because the whole of setting one aside is
  // not seeing it.
  held: TodoItem[];
  // What is merged into another unfinished item and waits for it. Kept apart like what is set
  // aside, since its work is carried by the row it names.
  merged: TodoItem[];
  done: TodoItem[];
  // How many finished items there are behind the page in hand — every one of them where nothing
  // is being searched for, and the ones that match where something is. It is what tells the
  // panel there is more to fetch, and what lets it say how far through it has got.
  doneTotal: number;
  // What was dropped: finished without being done, kept apart from what was done, newest first, as far as the page in
  // hand reaches, and how many there are behind it.
  dropped: TodoItem[];
  droppedTotal: number;
  // What the table's own columns hold, for the panel's conditions to be picked from: every worker
  // that does a row (an unassigned row being the built-in worker's), every room a request came from (null for one filed outside every room) and
  // every name a request was filed under. Read from the whole table and never narrowed, so a
  // condition that empties the list can still be changed to another.
  choices: TodoChoices;
  // How many rows the unfinished lists hold, whatever a search or a condition left of them.
  standing: TodoStanding;
  // Whether the owner has paused the auto-progression. It rides on the board because the panel
  // already asks for the board and the pause is a fact about this queue; it is read from the
  // archive like the rows are, so the screen says what is true whether the bot is up or not.
  paused: boolean;
  // A deployment holding the queue until no job is at work, apart from the owner's pause and let go by
  // another button: what it carries, what it takes away, whom it waits for and until when.
  deployHold: DeployHold | null;
}

// One line of the board as the board reads it, with the list it stands in: what a word naming one item reads in place of
// the whole board.
export interface TodoBoardRow {
  list: "queue" | "pending" | "held" | "merged" | "dropped" | "done";
  item: TodoItem;
}

export interface TodoStanding {
  queue: number;
  // The rows of the queue a job works on now, a held one still ending included, one waiting for its seat not.
  running: number;
  // The rows of the queue whose close merged their commit and that wait, no run going, for its deployment, those a
  // deployment under way carries among them.
  deploy: number;
  // Of those, the rows a deployment under way carries: counted by the panel from the deploy view, 0 as the server
  // answers it.
  deploying: number;
  pending: number;
  held: number;
  merged: number;
}

export interface TodoChoices {
  workers: string[];
  chats: (number | null)[];
  requesters: string[];
}

// One finished item whose unfinished note still stands, as the raising form offers it beside the note being viewed:
// enough to pick it by, its numbered strands among it, and nothing else, since the note itself is read on the row it
// belongs to (docs/web.md, the TODO panel's section). A note already resolved is none: it has been settled, and
// settling it again is a different act done on its own row.
export interface StandingNote {
  id: number;
  title: string;
  // The note's numbered strands, none where it numbers none and is taken up whole.
  strands: NoteStrand[];
}

// Who settled a question a job put to the owner: their own answer, wherever they gave it, or the job's
// recommendation, which bmo-job settles it with once its time runs out with no answer.
export type QuestionSettler = "owner" | "recommendation";

// One question a job stopped to ask the owner, as the console reads it. The job is standing
// still while it is open, which is why the console shows it rather than leaving it to the chat.
export interface JobQuestion {
  id: number;
  // The item the asking job is a run of, or 0 for a question asked with no item. A question is read back with its item
  // afterwards.
  todoId: number;
  // Who asked: the name the asking run gave, which its talk messages carry too.
  asker: string;
  // The person the question is put to, where it names the account whose person answers it: that account's name, null
  // where the account service does not name it; null where the question names no account.
  answerer: { name: string | null } | null;
  question: string;
  options: string[];
  // Which option the job would take by itself, counted from zero, where its recommendation is that option word for word;
  // null where it names no choice, as words of its own or none at all, so no choice wears the mark.
  recommended: number | null;
  // The free answer the job would take by itself where it names no choice; null on every other. The wait settles on
  // it, or on the recommended option, where nobody answers.
  recommendation: string | null;
  // The one line saying why the job would not decide this itself; empty where it named none.
  why: string;
  askedAt: number;
  // When the question settles on the recommendation if nobody answers, in seconds, as bmo-job holds it: the end of the
  // countdown while it runs; null while it stands stopped, and on a question with no due time, which nothing settles
  // in his place.
  dueAt: number | null;
  // The option a settled question was settled on, counted from zero; null while open or where it was settled in words.
  chosen: number | null;
  // The words a settled question was settled on where no option was taken: the owner's own, or the recommendation's.
  answer: string | null;
  // The seconds the countdown still had when they stopped it, or null while it runs.
  pausedLeft: number | null;
  settledAt: number | null;
  settledBy: QuestionSettler | null;
}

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

// A supervisor's loop as the stream tells it in each room the supervisor answers: on from `since` while its program
// runs, `movedAt` the last time it was seen to move, `here` whether all it does is that room's own work. It carries no
// word of the work. Like every event of the present it carries no id.
export interface LoopEvent {
  id: null;
  type: "loop";
  chatId: number;
  speaker: RoundSpeaker;
  on: boolean;
  since: number;
  movedAt: number;
  here: boolean;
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
  type: "agency-run";
  // The agent the run or the session is of, and the run where the event names one; null where it names none.
  agent: string | null;
  run: string | null;
  todoId?: never;
  document?: never;
  review?: never;
} | {
  type: Exclude<BotEventType, "todo" | "worker-run" | "todo-talk" | "document-talk" | "document-translation" | "code-review-talk" | "code-review" | "agency-run" | "voice-briefing" | "voice-briefings-stopped">;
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

export interface JobRecord {
  id: number;
  // The systemd unit the job ran in, which is the name its log lines are kept under.
  unit: string;
  chatId: number;
  model: string | null;
  launchedAt: number;
  finishedAt: number | null;
  outcome: string | null;
  ok: boolean | null;
  // The TODO item this run belongs to — the only number the screen shows for it — and which
  // attempt of that item it was. Null and 0 for a job nobody filed an item for.
  todoId: number | null;
  attempt: number;
  // Why a job with no item was launched, as its launcher wrote it; null for a run of an item and
  // for a row written before launches had to say.
  purpose: string | null;
  // The role it ran as, which is the name its log is kept under and the screen it belongs to.
  worker: string;
  // The repository it ran in and the checkout of it, each null where the agency names none.
  repository?: string | null;
  checkout?: string | null;
}

// What the status route is answered with: the bot's picture of now, and the archive's
// record of what came before. A bot that does not answer leaves the first half empty.
export interface ExecutionHistory {
  id: string;
  root?: string;
  workKey?: string;
  model?: string | null;
  attempt?: number;
  nativeState?: string;
  sharedPane?: boolean;
  parent: string | null;
  provider: string;
  line: string;
  state: string;
  exitCode: number | null;
}
// A standing watch the chat agent set on itself: what it waits for and how its checks have gone. A check
// watch is held by a runner whose unit the row names; a timer is held by no run.
export interface WatchView {
  id: number;
  kind: "condition" | "timer";
  chatId: number;
  // The short name a line shows the watch by, and the note the whole of what it promised. A watch
  // carrying no name is shown by the head of its note instead, which is what a null means.
  name: string | null;
  note: string;
  condition: string | null;
  dueAt: number | null;
  deadlineAt: number;
  intervalSeconds: number | null;
  lastCheckedAt: number | null;
  lastExit: number | null;
  unit: string | null;
  // The memory it serves, or null for a watch nothing closing a memory will end. An archive copied
  // before the column reads it as null.
  memoryId: number | null;
  // The run holding this watch, as a stop names it. A timer and a check between two runs are held
  // by nobody and name nothing.
  stop?: StopTarget | null;
}

export interface StatusView {
  executions?: ExecutionHistory[];
  watches?: WatchView[];
  reachable: boolean;
  live: LiveRun[];
  compacting: ChatCompaction[];
  liveAt: number | null;
  gates: GateRunRecord[];
  runners: RunnerRecord[];
  jobs: JobRecord[];
}

export interface AccountUser {
  name: string;
}

// A user's person's name, job title, rank, duty, contact details and profile message (docs/accounts.md, 「Users and
// senders」); every field is empty where the account keeps none.
export interface UserProfile {
  fullName: string;
  jobTitle: string;
  rank: string;
  duty: string;
  landline: string;
  mobile: string;
  email: string;
  message: string;
}

// A profile as it is written: the name, the job title and the contact details whole, and the rank, the duty and the
// profile message where named, each left as it stands where absent.
export interface ProfileAsk {
  fullName: string;
  jobTitle: string;
  landline: string;
  mobile: string;
  email: string;
  rank?: string;
  duty?: string;
  message?: string;
}

// The sorts of thing a `context` line carries, as its name: which of the things put in front of a
// send before it ran this one was. The writer settles it — a picker's library and a standing entry
// each answer for their own — and a sort this list does not know still reads as what it is.
// What a line says became of what it records, in the writer's own words.
// How a reference document went in, on its `context` line: its full text with that send, or a
// one-line mark for a version the session already held.
export type AgentLogContextState = "attached" | "held";

// One line of what an agent did, as whoever read that run's stream wrote it down. The bot
// writes it and this app only reads it.
// The tool a line is about, as its chip shows it.
export interface AgentLogTool {
  name: string;
  icon: string | null;
}

export interface PushDevice {
  endpoint: string;
  kinds: PushKind[];
  createdAt: number;
  lastSentAt: number | null;
}

// What the console can say about push before a browser has been asked anything: whether this
// machine holds keys at all, the public half a browser needs to subscribe, and the devices
// already subscribed under this account.
export interface PushState {
  configured: boolean;
  publicKey: string | null;
  devices: PushDevice[];
}

// What one notification carries. It is a nudge to open the console rather than the thing
// itself: a line to read at a glance and where to go for the rest of it.
export interface PushPayload {
  // The kind of news, or `test` for the account screen's test ring, which no device can refuse.
  kind: PushKind | "test";
  title: string;
  body: string;
  // Where pressing it goes, as a path inside the console.
  url: string;
  // What this notification is about, so a second one about the same thing replaces it on the
  // screen instead of standing beside it.
  tag: string;
}

// Every provider the bot carries, as the bot names them.
export type AgentMode = AgentProviderName;

// The agency screens' shapes, as the agency, bmo-job and the receiver answer them (each one's `docs/api.md` or `docs/boundary-api.md`).

// What one run of an agent spent, named by the run its log lines are kept under. A send of the chat agent's
// chat carries its whole round — the roads of every run of it and their sum — and any other run
// carries its own reading with no roads. A run nothing was recorded for has no spend.
export interface RunFigures {
  run: string;
  roads: RunRoad[];
  spend: SpendFigure | null;
}

// Which of the agency's two axes or its places an entry of the agent list is (the agency's docs/agents.md, 「Two
// axes」): a supervisor, a role, or a repository.
export type AgentAxis = "supervisor" | "role" | "repository";

// One run a role's slot is let in for now, as the agency's `GET /slots` answers it: the path it works at, the
// provider and model it went out on, the source that asked for it, since when it holds the slot, in epoch
// milliseconds, the role session it is bound to, the run its binding names — for a slot on a role session, the run of
// that session's send while one runs —, the job whose run it is, and the line naming its work. A field the answer
// does not carry stands as none.
export interface RoleSlotRun {
  role: string;
  path: string | null;
  provider: string | null;
  model: string | null;
  source: string | null;
  since: number | null;
  session: string | null;
  runName: string | null;
  jobId: number | null;
  title: string | null;
  // The agent of the role the run was let in on; none where the agency names none.
  agent: string | null;
  // The place of that agent's seat; none where the agency names none.
  seatPlace: string | null;
  // The room the run ledger says the run works for, where it names one; read only where a list stands it.
  roomId: number | null;
}

// One checkout of a repository, as the agency answers it: its name, path and node, and the job holding it where one
// does — the job, its item and the role it runs as —, each none where it is not held or the answer does not say.
export interface RepositoryCheckout {
  name: string | null;
  path: string | null;
  node: string | null;
  jobId: number | null;
  itemId: number | null;
  role: string | null;
}

// One entry of the console's agent list: a supervisor, a role or a repository, as the agency's own lists answer it.
// Every field belongs to one axis and stands empty — null, false, nought or no entries — on the others.
export interface AgentSummary {
  name: string;
  kind: AgentAxis;
  // What the entry is called: a supervisor's and a repository's label, and a role's name alone. Null where the answer
  // names none.
  label: string | null;
  // The other names the owner calls a supervisor by.
  aliases: string | null;
  // The mark the agency answers for a supervisor and a repository; null where it answers none.
  icon: string | null;
  // How a supervisor's session is carried (the agency's docs/supervisors.md): one session across its rooms or one in
  // each, its window's rounds or its settings' pieces, and whether it answers every room that names nobody.
  sessionScope: "agent" | "room" | null;
  promptShape: "window" | "pieces" | null;
  defaultAnswerer: boolean;
  // A supervisor's road, or the provider a role's next run goes out on with the model and effort its roads name there,
  // and why a role's runs wait; each null where the agency names none.
  provider: string | null;
  model: string | null;
  effort: string | null;
  waitingFor: string | null;
  // A role's line, how many of its runs go and wait, its cap, and the runs its slots hold now.
  line: string | null;
  running: number;
  waiting: number;
  maxConcurrent: number | null;
  runs: RoleSlotRun[];
  // A repository's path, the node it stands on, and its checkouts.
  path: string | null;
  node: string | null;
  checkouts: RepositoryCheckout[];
}

// One job of a worker's as the foot of its screen reads it, the way the CLI's own status line does:
// which item it is, how long it went, how many tools it called and what each model it used spent.
export interface JobLine {
  // The job itself, by its number: what its log is read by and what its run's name is built from.
  job: number;
  // Its run's one name (docs/web.md, 「A run is named by the run its log lines are kept under」).
  run: string;
  // The agent under whose name the job's log lines stand: the worker it ran on, the agent of its session.
  agent: string;
  todoId: number | null;
  title: string | null;
  // Why a job with no item was launched, as its launcher wrote it.
  purpose: string | null;
  startedAt: number;
  // Null while the job runs.
  finishedAt: number | null;
  tools: number;
  // One entry a model, read off the usage rows of a finished job and off the session record of a
  // running one. Empty where neither has anything to say.
  models: Array<TokenSplit & { model: string }>;
  // What the job's send spent, every model's together: the agency's own figure once the job has ended, and while it
  // runs what its run's requests have reported so far. Null where nothing has been reported.
  spent: TokenSplit | null;
}

// A job's prompt as a person reads it (the agency's docs/worker-language.md, 「A job's prompt」): its Korean
// reading, and the English its worker was handed where that says something else.
export interface JobPrompt {
  text: string;
  english: string | null;
}

// One line of a tally, whichever way the rows were grouped. The plain total counts every row
// there is; the kinds cover only the rows carrying them, and the two unsplit figures — how many
// rows carry none and what those carry — say how much of the line they do not cover, so a figure
// worked out from the kinds is never shown without saying what it leaves out.
export interface UsageTally extends TokenSplit {
  tokens: number;
  runs: number;
  unsplitRuns: number;
  unsplitTokens: number;
}

// What one agent's sessions carry now, as the agency counts it for the agent's jobs.
export interface AgentContext {
  agent: string;
  contextTokens: number;
}

// What one agent has cost over a window, counted from the rows the bot writes as each of its
// runs answers. Every run carries the name of the agent that made it, so this is a real sum per
// agent — and an agent with no row at all is simply absent, which is not the same as nought.
export interface AgentTokenUsage extends UsageTally {
  agent: string;
}

// The slot the chat runs on now, as the agency names it (docs/web.md, 「Usage in the title bar」): the provider its
// road answers on, under the label the agency gives it, and the login it walks to where the provider holds logins,
// with how many it holds, which is what says whether naming one tells anything apart. Its two windows are the
// agency's headline pick of the slot's own; a window it states no reading for is null.
export interface ActiveUsage {
  provider: string;
  label: string;
  account: string | null;
  accountName: string | null;
  // The login's number within the account that owns it, counted from the accounts the console reads, or null where
  // the screen has no number for it and its name stands (docs/web.md, 「System and organisation」, the supply tab).
  loginNumber: number | null;
  logins: number;
  session: HeadlineWindow | null;
  week: HeadlineWindow | null;
  // What a provider paid by the request has left, where the agency reads one.
  balance: UsageBalance | null;
}

// What an account or a provider has left in money, as its balance reader last read it: the amount, its currency
// and when it was read, in epoch seconds.
export interface UsageBalance {
  amount: number;
  currency: string;
  seenAt: number;
  // The request allowance read with it, where its provider states one: how many requests of the day are used,
  // the day's ceiling, how many are left, and what the allowance covers as the agency's word for it, or null
  // where it covers every request.
  requests: { used: number; limit: number; left: number; scope: string | null } | null;
}

// One registered account and what it has left: its own session and weekly windows and no other account's, null
// where the agency states none.
export interface AccountUsage {
  id: string;
  name: string;
  // The login's number within the account that owns it, counted over every login the reader is told of, or null
  // where none was counted and its name stands (docs/web.md, 「System and organisation」, the supply tab).
  loginNumber: number | null;
  provider: string;
  label: string;
  session: HeadlineWindow | null;
  week: HeadlineWindow | null;
  balance: UsageBalance | null;
}

// A provider's own road and what it has left in money: one that is switched on and keeps a balance, other than
// the slot the chat runs on.
export interface RoadUsage {
  provider: string;
  label: string;
  balance: UsageBalance;
}

// One meter a person's usage source answered: how much was used, the limit and what is left where the source states
// them, what the figures count, and when it resets in epoch seconds.
export interface UsageSourceMeter {
  name: string;
  used: number;
  limit: number | null;
  remaining: number | null;
  unit: string | null;
  resetsAt: number | null;
}

// A usage source the signed-in person added (the agency's `docs/usage-sources.md`): its last reading, and why the
// last read failed where it did. The secret is a name, never a value.
export interface UsageSource {
  id: number;
  name: string;
  url: string;
  secret: string | null;
  enabled: boolean;
  meters: UsageSourceMeter[];
  readAt: number | null;
  failure: string | null;
  failedAt: number | null;
}

// The platform's supply as a platform screen reads it: the slot the chat runs on, each provider's road that keeps a
// balance, and every account the platform lists.
export interface PlatformUsage {
  // Null where the agency names no slot.
  active: ActiveUsage | null;
  // Each provider's own road that keeps a balance, in the order the agency lists the providers.
  roads: RoadUsage[];
  // In the order the agency lists them.
  accounts: AccountUsage[];
}

// One person's own logins, each with what it has left, by the person's user id.
export interface PersonUsage {
  user: string;
  accounts: AccountUsage[];
}

// What the reader's own usage is: the logins the relations answer them owner of and nothing of anyone else's, an
// administrator's adding the platform's roads that keep a balance, with the platform's supply apart for the
// administrator's platform screens.
export interface UsageView {
  // The first of the reader's own logins, the slot their own work goes out on; null where they hold none.
  active: ActiveUsage | null;
  // For an administrator, each provider's own road on the platform that keeps a balance; none for anyone else.
  roads: RoadUsage[];
  // The reader's own logins, in the order the agency lists them.
  accounts: AccountUsage[];
  // What each worker's jobs have spent over the week, only where the agency carries a figure.
  agents: AgentTokenUsage[];
  contexts: AgentContext[];
  // The platform's supply, for an administrator alone; null for anyone else.
  platform: PlatformUsage | null;
  // Each person's own logins, for an administrator's list of people; none for anyone else.
  people: PersonUsage[];
}

export interface RoleView {
  name: string;
  label: string;
  bundles: { name: string; label: string }[];
}

export interface AgentList {
  reachable: boolean;
  // The supervisors, then the roles, then the repositories, each in the order the agency lists them.
  agents: AgentSummary[];
  // Every role, with the bundles it gives, in the order the agency lists them; empty while it is not answering.
  roles: RoleView[];
  // The line a job's run goes out on: the line of the role the agency's newest job ran as, null where it lists no
  // job. A role on another line is one a runner runs as (docs/web.md, 「Home screen」). Absent before the list arrives.
  jobLine?: string | null;
  // The gate order is the gate unit's; null while no unit answers it.
  gateOrder: GatePartView[] | null;
  // The registration name of the receiver's default answerer, whose rounds are the chat agent's; null where the
  // receiver did not say.
  defaultAnswerer: string | null;
}

// The kinds of line an agent's log holds, in the words the writer stores. A `context` line is
// what a send was handed before it ran, and its name says which sort of thing that was.
export type AgentLogKind =
  | "start"
  | "thinking"
  | "text"
  | "tool"
  | "tool-result"
  | "prompt"
  | "context"
  | "note"
  | "end"
  // A pane program's record of what its send is doing — the phase, a call starting or settling, the usage, how full
  // the session stands — and the answer it gave (the agency's docs/run-records.md, 「Agent log」).
  | "progress"
  | "answer";

export type AgentLogState = "requested" | "running" | "succeeded" | "failed" | "unverified" | "unavailable" | AgentLogContextState;

export type AgentLogContext =
  | "room"
  | "memory"
  | "person"
  | "document"
  | "situation"
  | "knowledge"
  | "archive";

export interface AgentLogLine {
  id: number;
  agent: string;
  // Which single run of that agent the line belongs to, so the screen knows where one run
  // ends and the next begins.
  run: string;
  chatId: number | null;
  at: number;
  kind: AgentLogKind;
  // The tool a call or its result is about; an MCP tool keeps its own name, as its road wrote it.
  name: string | null;
  // How a call or its result shows the tool: the tool's own name — an MCP tool's without its server
  // — and the icon the tool declares, or null for the one icon every other tool takes. Null on a line
  // about no tool.
  tool: AgentLogTool | null;
  // The Task call this line came out of, so a co-worker's branch reads on its own.
  parent: string | null;
  // The tool_use id: a call carries its own, a result carries the id of the call it answers.
  ref: string | null;
  // How the run itself said that line ended: a call requested, a result succeeded or failed. Null
  // on a line whose writer said nothing of the sort.
  state: AgentLogState | null;
  // Whether the line was cut at the per-line cap.
  truncated: boolean;
  text: string;
  // What a result changed, file by file, where a job's record holds it: a file tool's one file, or
  // every file a shell command changed. Empty on every other line.
  patches: AgentLogPatch[];
  // Files a shell command changed that the provider counted but did not record.
  patchesMore: number;
  // What the agency's call clock said of a tool call, on a note it wrote; absent or null on every other line (the
  // agency's `docs/agent-control.md`, 「A run's tool calls are held to a clock」).
  clock?: AgentLogClock | null;
  // The move of a job's review a note records, as the fields the agency kept on it (its `docs/job-review.md`, 「The
  // record」); absent or null on every other line.
  review?: AgentLogReview | null;
}

// One move a job's review made, as the agency writes it down: the move's code, the stage of the plan and the round it
// was made at (the stage null where the job runs no plan), and who made it.
export interface AgentLogReview {
  code: string;
  stage: number | null;
  round: number;
  actor: AgentLogReviewActor;
}

export type AgentLogReviewActor = "supervisor" | "owner" | "verifier" | "agency";

// What befell a call when the clock wrote: it began, it was still running, the supervisor was asked about it, kept
// it, could not be asked, it was cut, or it ended.
export type AgentLogClockEvent = "started" | "running" | "asked" | "kept" | "ask-failed" | "cut" | "ended";

// One note of the agency's call clock, as fields: the call's id where the note carries one, the tool, the one-line
// summary of its command, its process, how long it had run, and what each event adds.
export interface AgentLogClock {
  event: AgentLogClockEvent;
  call: string | null;
  tool: string;
  command: string;
  pid: number | null;
  elapsedMs: number | null;
  silentMs: number | null;
  keptMs: number | null;
  why: string | null;
  cut: "no-progress" | "no-process" | "supervisor" | "stop" | null;
  outcome: "completed" | "failed" | "ended-with-send" | null;
}

// One run of changed lines as the provider recorded it: where it starts and how long it is on
// either side, and its lines, each led by "+", "-" or a space.
export interface AgentLogHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

// What was done to one file. An edit carries its hunks and no type; a write says whether it
// created the file or replaced it, and a created or deleted file comes as its content with no
// hunks. `by` says whether a file tool made the change or a shell command did, which is what the
// terminal heads it by.
export interface AgentLogPatch {
  filePath: string;
  type: "create" | "update" | "delete" | null;
  by: "tool" | "command";
  hunks: AgentLogHunk[];
  content: string | null;
  // The change is bigger than the screen is sent; the result is read the ordinary way instead.
  tooLarge: boolean;
}

// The seat one stage's own send took, as the job's review answers it (the agency's `docs/job-review.md`,
// 「Stages」): what it runs as, and what it settled on once its send opened. Every field is null where the answer
// names none, which is what an agency that answers no per-stage seat leaves every stage with.
export interface JobStageSeat {
  // The kind of stage it is — `investigation`, `implementation` or `verification` — as the agency's plan names it.
  key: string | null;
  role: string | null;
  agent: string | null;
  provider: string | null;
  model: string | null;
  // Whether its send has settled a seat yet; false for a stage the job has not reached.
  taken: boolean;
  // The part it works where the work was divided into parts, its place among them counted from 1, and how many
  // there are; each null where it works no part.
  part: string | null;
  partIndex: number | null;
  parts: number | null;
}

// What a stage's send last reported, off the item's review: its words, who wrote them and when, in epoch seconds.
export interface JobStageReport {
  body: string;
  actor: string;
  at: number;
}

// Where one stage of a job stands: over and done, its send going or its report under review, or not come to yet.
export type JobStageState = "done" | "running" | "waiting";

// One stage of a job's plan, as the console server folds the job's own review, the runs its sends left on the
// ledger and its item's review into it, for the job modal's stage list (docs/web.md, 「Where the log comes
// from」).
export interface JobStage {
  // The stage's place in the plan, counted from 1.
  n: number;
  // The plan's own sentence for the stage; null where the plan left it blank.
  label: string | null;
  seat: JobStageSeat | null;
  state: JobStageState;
  // What its runs took, in seconds, summed over the ledger's spans and counted to the reading while one runs;
  // null where neither the ledger nor the review says how long it stood.
  seconds: number | null;
  // Seconds its job waited for a seat before taking it up; null where nothing says, a stage not reached among them.
  waited: number | null;
  // Whether that wait goes now, `waited` counted to the reading.
  waiting: boolean;
  // How many times its work was sent back, counted from the item's review.
  rejections: number;
  report: JobStageReport | null;
}

// One job's stages, in its plan's order, as `GET /api/jobs/{jobId}/stages` answers them.
export interface JobStages {
  job: number;
  // Empty where the job runs no plan of stages, which is what a job of one stage does.
  stages: JobStage[];
}

// How long some stages took: how many there were, their seconds together and the average of one.
export interface StageTime {
  stages: number;
  seconds: number;
  average: number;
}

// The stages one role ran on one model; each null where the stage's seat names none.
export interface StageSeatTime extends StageTime {
  role: string | null;
  model: string | null;
}

// The stages of one kind, `investigation`, `implementation` or `verification`, together and by seat.
export interface StageKindTime extends StageTime {
  key: string;
  seats: StageSeatTime[];
}

// The stage times over the jobs read, as `GET /api/stage-statistics` answers them.
export interface StageStatistics {
  // The jobs some stage of which is counted, and when the oldest of them started, in epoch seconds.
  jobs: number;
  since: number | null;
  kinds: StageKindTime[];
}

export interface AgentLogPage {
  lines: AgentLogLine[];
  // Whether another page waits on the side this one was read towards: older lines for the page
  // a screen opens on, newer lines for a page read forward from a moment in the log.
  hasMore: boolean;
  // Only a page a screen opens at — a moment in the log, or one run — says this, since such a page has the log
  // above its head.
  hasOlder?: boolean;
  // The page a link names where the agency holds no such run: the screen says the log cannot be read.
  unavailable?: true;
  // A followed background line has left its room's list, so no more lines are asked after.
  ended?: boolean;
}

// One of a slot's two headline windows, as the bot picked it: its share and when it starts over.
export interface HeadlineWindow {
  name: string;
  utilization: number;
  resetsAt: number | null;
  durationMinutes: number | null;
  limitName: string | null;
}

// The fallback as the agency answers it (its `docs/api.md`, 「providers, models and model files」): the account runs
// on Claude Code go out on now, and the Claude Code entry's own list, the accounts in the order it walks them. What the
// screen learns of a credential is the path it is reached by — no token and no file body is here.
export interface FallbackView {
  accounts: ClaudeAccountView[];
}

export interface FallbackChanged {
  ok: true;
}

/** A Claude account's sign-in under way: its identifier and the address it is approved at (the agency's
 * `docs/cache-fallback.md`, 「Signing an account in from the console」). */
export interface ClaudeLoginStarted {
  login: string;
  url: string;
  // The name of the account it signs in: the one the agency gave a new login whose start named none.
  name: string;
}

// What the bot answers when one runner is stopped from a run's row. The row is closed by the
// runner itself once the signal reaches it, so this says only which unit was asked to end.
/**
 * What a stop answers with. The target is the one it reached, and the state says how far it got:
 * a run asked to stop is still winding up, a run confirmed is gone (`the agency's docs/agent-control.md`
 * 「Stopping」). `unit` and `agent` stand where the target was a unit and a row still named one,
 * which is what the board read back before targets had a kind of their own.
 */
export interface RunStopped {
  ok: true;
  target: StopTarget;
  state: "asked" | "confirmed";
  // How many runs this one stop reached: one for a run, an item's own count for an item.
  runs: number;
  unit?: string;
  agent?: string;
}

// What stopping everything answers with: what was asked, and what could not be — a run that ended
// between the reading and the asking is the ordinary way the second happens, and it never keeps
// the rest running.
export interface RunStopAll {
  ok: true;
  stopped: Omit<RunStopped, "ok">[];
  refused: { target: StopTarget; why: string }[];
}

// What a screen may know about a Claude account. It is the account's own row, its place in the
// order the Claude road walks, one fact about its login — whether it stands, is near its end or is
// gone — and where the road stands with it: whether the owner chose it to run on now, whether runs go
// out on it now, and how long a limit rest keeps it out of the walk.
//
// **The path is the whole of what is shown of a credential.** No token, no cookie and no part of a
// credential file's body is in this view, so nothing that renders it or carries it can put one on a
// screen: what the browser learns is where the login is kept and when it ends, which is exactly
// what the owner needs to sign it in again and nothing more.

export interface ClaudeAccountView {
  id: string;
  name: string;
  place: number;
  enabled: boolean;
  // How the credential is reached — a configuration directory, or the file a long-lived token sits
  // in — and the path it is reached by. Never the credential.
  credentialKind: ClaudeCredentialKind;
  credentialPath: string;
  login: LoginStanding;
  // The command that signs the login in again on the agency's machine, or null where no login is held there.
  loginCommand: string | null;
  // Whether its runs there go out on its token for the work nodes now.
  onToken: boolean;
  // The account's token for the work nodes where it is gone, never made or near its end, else null.
  nodeToken: NodeTokenNotice | null;
  // The command that makes that token, or null for an account that has none.
  nodeTokenCommand: string | null;
  // When the token kept apart for the work nodes ends, in seconds, or null where none is held.
  nodeTokenEndsAt: number | null;
  // When the login ends, in seconds, or null where it has no end to read — a login the CLI renews
  // for itself, or one whose file says nothing. Neither is a login that has ended.
  loginEndsAt: number | null;
  // An `api-key` account's secret, the name its key is saved under, and the workspace its requests are spent in; none
  // on every other kind. The key itself never reaches the console.
  keyFile?: string | null;
  workspace?: string | null;
  // How many roads of supervisors and agents name it; one named by any is not removed.
  roads?: number;
  // Until when, in seconds, a limit rest keeps this account out of the walk, or null where none does.
  restUntil: number | null;
  // The person the account belongs to, by their user id — a number as the agency writes it — or none for the
  // platform's (the agency's `docs/supply.md`, 「Owned supply」).
  userId?: number | string | null;
  // The organisation unit a platform account is given to, or none where it stands the platform's own.
  unitId?: number | null;
}

/** An account's token for the work nodes where there is something to tell of it, `endsAt` in seconds. */
export interface NodeTokenNotice {
  stands: "gone" | "missing" | "ending";
  endsAt: number | null;
}

/** How a login is standing: held nowhere on the agency's machine, answering, near its end, or gone. */
export type LoginStanding = "none" | "standing" | "ending" | "gone";

// The agency holds more than one Claude login, and each of them is an account: a name the owner gives it, an on/off,
// and where its credential is reached. Accounts are registered and never walked on their own: each road of an agent
// or a supervisor names the account it goes out on (the agency's `docs/cache-fallback.md`, 「The accounts are
// registered, never walked」), and everything a login owns — its sessions, its transcripts, its usage windows, its
// rest — belongs to the account rather than to the road.
//
// **What is kept is where a credential is, never a credential.** A row carries a path and
// nothing else: no token, no cookie and no part of a credential file's body crosses to the console.

// How a run reaches an account's login.
//
// - `directory` — the account names a configuration home of its own, and the CLI keeps that
//   login in that directory's `.credentials.json`. Two directories are two logins with nothing
//   shared.
// - `token` — the account names a file holding the long-lived token the CLI issues, handed to a
//   run as `CLAUDE_CODE_OAUTH_TOKEN`. Such a token stands for a year, carries no refresh of its
//   own and is inference-only, so it dies rather than lapsing.
// - `api-key` — the account names a configuration home and the secret an Anthropic API key is saved under, its
//   requests spent in its workspace where it names one; it holds no login and no usage window.
// - `endpoint` — the account is Claude Code run against another provider's endpoint, which this screen lists and
//   does not edit.
export type ClaudeCredentialKind = "directory" | "token" | "api-key" | "endpoint";

// What a node's last check came to, in the words every list says it in (the node unit's docs/nodes.md, 「The state
// words」), read from the shared policy Rust reads them from too. The web console reads this file as
// herdr's labels do, so the lists cannot say a state differently. Nothing here touches the archive or
// the machine.

export const NODE_KINDS = ["ssh", "jake"] as const;

export type NodeKind = (typeof NODE_KINDS)[number];

export const NODE_STATES = ["connected", "disconnected", "auth", "hostkey", "unreachable", "error", "unknown"] as const;

export type NodeState = (typeof NODE_STATES)[number];

// How a state reads at a glance: reached, not reached, or not yet asked.
export type NodeTone = "good" | "bad" | "unknown";

// What a gate order is: where each gate stands against a chat round (`the gate unit's docs/gates.md`). The pre-gate
// and post-gate parts are steps in the order a round passes them, a step holding the gates the round
// starts together; the apart part is the gates that run outside any round. Which gates there are
// and where each stands is the deployment's own order, handed to whatever reads it.

// What a step of the gate order may run under, where it runs in some rounds only: the round replaces
// the agent's session, or the room's dialect folds its answers (`the gate unit's docs/chat-providers.md`).
export const gateConditions = ["fresh-session", "folding-dialect"] as const;

export type GateCondition = (typeof gateConditions)[number];

// A gate's place in a step: the gate alone, or the gate with the one condition its step runs under.
export type GatePlace = string | { readonly key: string; readonly condition: GateCondition };

export interface GateOrder {
  pre: readonly (readonly GatePlace[])[];
  post: readonly (readonly GatePlace[])[];
  apart: readonly string[];
}

export type GatePart = keyof GateOrder;

export interface GatePlaceView {
  key: string;
  condition: GateCondition | null;
}

export interface GateStepView {
  places: GatePlaceView[];
}

export interface GatePartView {
  part: GatePart;
  // Whether the steps are a round's order. The apart part's are not: each of its gates is a step of
  // its own, in the order the part lists them.
  inRound: boolean;
  steps: GateStepView[];
}

// The job screens' shapes, as bmo-job answers them (bmo-job's `docs/api.md`).

// Which chat is the owner's own, as this app itself knows it. The bot's health answer carries
// the same number, and this one is here for the screens that have to be drawn before any answer
// of the bot's has come back.
// The reader's own BMO beside the room: whether the entry for it stands in this room's menu at all, and the
// supervisor, its label, and the room it answers the reader alone in; those all null where the reader has none
// (docs/web.md, the room screen's overlay).
export interface RoomOverlay {
  stands: boolean;
  supervisor: string | null;
  label: string | null;
  room: number | null;
}

export interface OwnerChat {
  chatId: number | null;
  // The sender the signed-in person's console words stand under: their account's identity on the record road.
  senderId: number | null;
  // The senders whose messages are the signed-in person's own, and so stand on the right: every one linked to their
  // account (docs/web.md, 「Which messages stand on the right」).
  senders: number[];
  // Whether the one signed in is the platform administrator.
  administrator: boolean;
  // Whether the one signed in answers the job questions that name no account: the administrator, and a member who
  // writes the live section.
  questions: boolean;
  // The room the signed-in person's job questions are answered in, where their card stands: the owner's private chat
  // for one who answers the questions naming no account, their own account's private room for any other; null where
  // none stands.
  questionRoom: number | null;
  // The name the signed-in person's messages are archived under: their own name, else their login; null where nobody
  // is signed in.
  name: string | null;
}

// One lot of words added to an item that already stands, as the archive's todo_notes holds it.
// The work is often already under way when the next condition is thought of, and this is where
// those words wait: who added them, when, and which job was running at that moment. Nothing
// edits or deletes one, so an item read afterwards says what was asked of it while it was being
// done.
export interface TodoNote {
  id: number;
  todoId: number;
  author: string;
  // Who the author is in Telegram, where the words came from somebody the archive knows.
  authorId: number | null;
  text: string;
  addedAt: number;
  jobId: number | null;
  // When a running session was handed these words. Null is a note no running job has been handed.
  deliveredAt: number | null;
  // Whether the words may be in a run already: a change of the chat agent's made after them has been handed
  // to a job, or they were handed themselves. Taking them back does not reach into that run.
  carried: boolean;
  // "change" is the chat agent's change to the item's brief, the only kind a running job is handed; null is
  // words a person, a supervisor or a job added.
  kind: "change" | null;
  // When the words were taken back, and by whom. The row stays where it is and is marked instead
  // of being deleted, so the item still says that this was asked and then withdrawn; no reading
  // and no prompt carries it again.
  removedAt: number | null;
  removedBy: string | null;
}

// One change of an item's approval, given or taken back, as the item's approval record keeps it
// (docs/todo.md, 「Approval」): whose hand it was, the road it came by and when, in seconds. The way
// an approval came is null on one taken back.
export interface TodoApproval {
  id: number;
  // An approver's approval, which lets the item's work begin, or the chat agent's recommendation, which moves nothing.
  kind: "approval" | "recommendation";
  // The caller whose token gave it, or null for the shared token or one recorded with no caller.
  caller: string | null;
  at: number;
}

// What the console asks the bot to do to one row. reorder carries the whole queue in its new
// order rather than a step, since dragging says where every row stands rather than which way one
// of them went. resolve carries the line that says why a finished item's unfinished note no longer stands.
export type TodoAction =
  | "approve"
  | "move"
  | "top"
  // Behind every other row of the queue, in one step; the rest keep their numbers.
  | "bottom"
  | "drop"
  | "reorder"
  | "resolve"
  // A new row raised out of an unfinished note being read, on the reader's own words about it.
  | "raise"
  // Words added to an item that already stands. They accumulate on the row rather than replacing
  // anything, and a job that is running when they land is handed them before it may report.
  | "append"
  // One of those lots of words taken back. It is marked rather than deleted, so the item keeps
  // the record that it was said; what it asked for reaches no later reading and no later prompt.
  | "unappend"
  // Set aside for now, and taken back. Neither is a deletion: the row keeps its place.
  | "hold"
  | "release"
  // Its job notices switched off, with the reason required, and switched back on.
  | "notices_off"
  | "notices_on"
  // The check its supervisor left to the reader on it marked done: it leaves the notices tab.
  | "checked"
  // Set aside as the owner's stop: whatever of the item is running is ended now, and what it finished is
  // kept to resume from once the hold is taken back. A reason is required.
  | "stop"
  // Which worker is to do it. An assignment, not a record: it is what the queue reads to decide
  // whose turn the item is.
  | "worker"
  // The provider and model its jobs go out on, its `model` label: `<provider>/<model>`, or `auto` for the agency's choice.
  | "model"
  | "agent";

// A check left to the reader on an item whose work is done (docs/web.md, 「The side panel」): what only the reader can
// look at, decide or do, in the reader's language as the supervisor that took the item's report wrote it.
export interface OwnerCheck {
  id: number;
  title: string;
  check: string;
}

// One moment a held item's hold waits for (docs/web.md, 「The side panel」): the item waited on, whether it waits for
// that item to be done or to go live, and how it stands, null while it is still to come.
export interface HeldWait {
  item: number;
  until: "done" | "live";
  outcome: "met" | "unreachable" | null;
}

// A held item as the notices tab shows it: its number, its title, why it is held and what its hold waits for.
export interface HeldItem {
  id: number;
  title: string;
  reason: string;
  // `follow` where the hold waits for an item that has not ended, `check` where neither the owner nor such a wait
  // made it, null for the owner's own hold.
  kind: "follow" | "check" | null;
  waits: HeldWait[];
}

export interface TodoActionResult {
  ok: true;
  // The number of the row a raising made, so the console can name it back rather than leaving the owner
  // to go and find it. Absent for every other verb, which makes no row.
  raised?: number;
  // How many runs a stop asked to end. Absent for every other verb.
  stopped?: number;
}

export interface QuestionAnswerResult {
  ok: true;
}

// A question's clock stopped or started again: what the countdown has left while stopped, and
// the time the question now settles by.
export interface QuestionPauseResult {
  ok: true;
  pausedLeft: number | null;
  dueAt: number | null;
}

// Who said one message of the talk about an item: the owner, or the chat agent answering them.
export type TalkSpeaker = "owner" | "bmo";

// One message of the talk an item carries, kept with the item so reopening it reads the whole talk
// back.
export interface TodoTalkMessage {
  id: number;
  todoId: number;
  speaker: TalkSpeaker;
  text: string;
  saidAt: number;
}

// The talk as the panel reads it: the messages kept with the item, and where the chat agent stands on it —
// whether it is answering now, and why the last message came back with nothing. Those two live in
// the running bot, and a bot that cannot be asked is answering nothing.
export interface TodoTalk {
  messages: TodoTalkMessage[];
  answering: boolean;
  failure: string | null;
}

// One message of the talk about a document, kept in the console's own table: for the owner's words, the passage,
// heading and version selected as they were said, and whether the document was read translated then.
export interface DocumentTalkMessage {
  id: number;
  speaker: TalkSpeaker;
  text: string;
  saidAt: number;
  passage: string | null;
  heading: string | null;
  version: string | null;
  translated: boolean;
}

// The talk as the drawer reads it: the messages kept, whether the chat agent is answering the last one now, and
// why the last came back with nothing.
export interface DocumentTalk {
  messages: DocumentTalkMessage[];
  answering: boolean;
  failure: string | null;
}

// The document viewer (`docs/documents-viewer.md`). A document is named by its root and its path inside that
// root; the absolute path never leaves the server.

// One root as the viewer's list shows it: its label, who writes the documents under it, and whether it is read
// at all. A root kept by a unit that serves no route for its documents stands in the list unread.
export interface DocumentRootView {
  key: string;
  label: string;
  writer: string;
  available: boolean;
  // Where a root read from nowhere belongs and why it is not read here, the sentence its unread mark is named by;
  // null for a root that is read.
  unread: string | null;
}

// What a document's group is: a person's common book, or one room's books and rules.
export type DocumentGroupKind = "person" | "room";

export interface DocumentGroup {
  key: string;
  kind: DocumentGroupKind;
  name: string;
}

export interface DocumentEntry {
  root: string;
  path: string;
  title: string;
  size: number;
  group: DocumentGroup | null;
}

export interface DocumentList {
  roots: DocumentRootView[];
  documents: DocumentEntry[];
  // Whether a document can be read translated: the translator is a unit's that serves the viewer no route yet.
  translation: boolean;
}

export interface DocumentView {
  root: string;
  path: string;
  label: string;
  writer: string;
  title: string;
  text: string;
  // The SHA-256 of the document's bytes.
  version: string;
  size: number;
  language: DocumentLanguage;
}

// One place a search of the documents found its words: the name, the title, or a line of the body with the
// text around it.
export interface DocumentMatch {
  root: string;
  path: string;
  title: string;
  where: "name" | "title" | "body";
  line: number | null;
  snippet: string | null;
}

// Where a question is answered: a document, and the mark of the heading inside it where one was found.
export interface DocumentSeekPick {
  root: string;
  path: string;
  title: string;
  heading: string | null;
}

export interface DocumentSeekResult {
  picks: DocumentSeekPick[];
}

// What the bot answers a launch with. The unit is up; the run itself is watched in the log.
export interface LaunchResult {
  ok: true;
}

// What the bot answers a word to a worker with. It is written down and handed to that worker's
// own session; what the worker answers reaches the owner's private chat, not this call.
export interface WorkerWordSent {
  ok: true;
}

// What the bot answers when the auto-progression is switched. The queue result is what the
// naming a resume asks for found; a pause names nothing and answers null. A resume lets go of the
// owner's pause alone, so it says whether a deployment's hold still stands.
export interface QueuePauseChanged {
  ok: true;
  paused: boolean;
  queue: string | null;
  deployHold: boolean;
}

// What the bot answers when the deployment's hold is let go by hand: what the naming the queue is
// then told found.
export interface DeployHoldReleased {
  ok: true;
  queue: string | null;
}

// The two languages a document is read in; a document is translated into the one it is not in.
export type DocumentLanguage = "ko" | "en";

// One part of a document as its translation stands: the original text of the part, and the
// translation where there is one, or the mark that it could not be translated with the translator's
// sentence saying why, where it said one.
export interface DocumentTranslationPart {
  part: number;
  source: string;
  text: string | null;
  failed: boolean;
  failure: string | null;
}

export interface DocumentTranslationFailure {
  reason: string;
  provider: string | null;
  model: string | null;
}

export interface DocumentTranslation {
  version: string;
  language: DocumentLanguage;
  target: DocumentLanguage;
  parts: DocumentTranslationPart[];
  // How many parts the bot is still translating; null where the bot could not be asked.
  pending: number | null;
  failure: DocumentTranslationFailure | null;
}

// The receiver screens' shapes: a room's messages and pages, its removal, its sends and the voice briefing's switch, as the console answers them

// One table's rows a room's removal takes or leaves, as bmo-server counts them (docs/control-port.md,
// `/rooms/remove`): the columns named are cleared on rows that stay.
export interface RoomRemovalRows {
  table: string;
  rows: number;
  cleared?: string[];
}

// A folder the removal takes: how many files stand under it, and each one by name where the
// confirmation names them — the brain's documents of the room.
export interface RoomRemovalFolder {
  path: string;
  files: number;
  documents?: string[];
}

// An archive copy holding the room, with the rows it holds, or why it could not be read.
export interface RoomRemovalCopy {
  path: string;
  rows: number | null;
  failure: string | null;
}

// What a room's menu offers of a supervisor's session and of clearing its record (docs/web.md, 「A supervisor's
// session handed over or reset」, 「Clearing a room's record」): whether the room is a supervisor's default one-to-one
// room, and, only there, the supervisors answering it whose session the reader may hand over or reset; and whether the
// reader may talk live in the room (docs/web.md, 「Live talk」).
export interface RoomSessionActs {
  ownRoom: boolean;
  agents: string[];
  live: boolean;
  // The waits after which a live talk takes the speaker to be done, where the supervisor holds them.
  liveWaits?: { silenceMs: number; patienceMs: number };
}

// What clearing a room's record took: how many messages and files went (docs/web.md, 「Clearing a room's record」).
export interface RoomCleared {
  messages: number;
  files: number;
}

// What removing a room's registration would take and leave, nothing written yet: the refusal where
// one applies, the warnings, and the settings naming the room that no declaration matches.
export interface RoomRemovalPreview {
  chat: number;
  refused: string | null;
  warnings: string[];
  goes: RoomRemovalRows[];
  stays: RoomRemovalRows[];
  pictures: string[];
  settings: { taken: string[]; undeclared: string[] };
  folders: RoomRemovalFolder[];
  copies: RoomRemovalCopy[];
}

// A room's chat providers as its dialog reads them (docs/web.md, the room screen's chat providers): every provider
// the receiver names, by its key and its own label, the keys the room is on in order, and whether that list was set
// or is the one the receiver reads off where the room stands.
// A chat service a room may be added from, as the room-add dialog offers it: its key and label, and what it lists
// and starts, and whether it finds people by name beyond the contacts (the receiver's `docs/api.md`, 「Rooms」).
export interface RoomAddService {
  key: string;
  label: string;
  listsRooms: boolean;
  listsContacts: boolean;
  startsChats: boolean;
  startsGroups: boolean;
  findsPeople: boolean;
}

// One room of a chat service's account, with whether the receiver holds it and whether it was added.
export interface RoomAddCandidate {
  id: number;
  title: string | null;
  kind: string;
  // Whether the receiver already holds the room, added or not.
  held: boolean;
  added: boolean;
}

export interface RoomAddPage {
  items: RoomAddCandidate[];
  more: boolean;
}

// Whether the rooms the reader's own messenger account on a chat service reads, of those that stand on no list, are
// kept, their own choice else the service's, and whether the service lists their account's rooms so one room's
// choice may be set over it.
export interface MessengerKeeping {
  service: string;
  label: string;
  keep: boolean;
  listsRooms: boolean;
}

// A room the reader's own messenger account on a chat service is in that was never added, with its own keeping
// choice: null where it follows the reader's and the service's.
export interface KeepingRoom {
  id: number;
  title: string | null;
  keep: boolean | null;
}

// A page of those rooms; `next` is the number the next page is read after, the last room the service listed.
export interface KeepingRoomPage {
  items: KeepingRoom[];
  more: boolean;
  next: number | null;
}

// One contact of a chat service's account, with the one-to-one the account already has with it, whether the
// receiver holds that room, and whether it was added.
export interface RoomAddContact {
  id: number;
  name: string;
  kind: string;
  roomId: number | null;
  held: boolean;
  added: boolean;
}

export interface RoomAddContactPage {
  items: RoomAddContact[];
  more: boolean;
}

export interface RoomAdded {
  chatId: number;
  title: string | null;
  // The people a room opened in the console could not let in, each by name with the pack's sentence for why; the room
  // stands with everyone else (docs/web.md, the room screen's section on opening a room and letting people in).
  missed?: RoomOpenMiss[];
}

/** An invite code to a shared room and when it runs out, in Unix seconds. */
export interface RoomInviteCode {
  code: string;
  expiresAt: number;
}

export type RoomPermission = "read" | "write" | "invite" | "kick" | "redact" | "settings" | "bring_supervisor" | "supervisor_tools";

/** A shared room's settings, as the receiver names them; all but the first four are the owner's alone to change. */
export interface RoomFederationSettings {
  title: string;
  supervisors_allowed: boolean;
  supervisor_messages_per_10min: number;
  supervisors_answer_each_other: boolean;
  succession_wait_secs: number;
  succession_mode: "vote" | "join_order";
  vote_early_close: boolean;
  succession_period_secs: number;
  history_visible: boolean;
}

/** A member of a shared room by their user id; `sponsor` names the person a supervisor came in with. */
export interface RoomFederationMember {
  user: string;
  name: string | null;
  server: string;
  sponsor: string | null;
  grants: RoomPermission[];
  permissions: RoomPermission[];
}

/** A shared room as its members panel reads it; `me` is the signed-in account's user id there. */
export interface RoomFederation {
  me: string | null;
  owner: string;
  admins: string[];
  members: RoomFederationMember[];
  settings: RoomFederationSettings;
  transfer: { to: string } | null;
  succession: { claims: string[]; open: boolean; votes: Record<string, string>; voters: string[] };
}

// One person a room opened in the console could not let in: their name and the reason in the pack's words.
export interface RoomOpenMiss {
  name: string;
  reason: string;
}

// A supervisor a reader may name on a room as they open it: whether it stands chosen as the dialog opens, and whether
// the reader may take it away.
export interface RoomOpenSupervisor {
  name: string;
  label: string;
  chosen: boolean;
  fixed: boolean;
}

// The largest file a place takes, and who declares it, by the name a person reads: for a room, the chat service on
// its list whose limit is the smallest (the receiver's `fileLimit`, docs/web.md, the room screen's input box).
export interface FileLimit {
  bytes: number;
  by: string;
}

// A room's limit as its input box reads it, none where none of its chat services declares one.
export interface RoomFileLimit {
  limit: FileLimit | null;
}

// What an input box holds the files attached to: the largest one file may be, and how many one send carries, each
// null where the place it sends to declares none.
export interface AttachLimits {
  largest: FileLimit | null;
  most: number | null;
}

// A room's chat services as the room information shows them, for the administrator alone (docs/web.md, the room
// screen's chat services): the providers the room stands on, in the receiver's order, each by its name in the pack.
// Which services carry an added room is fixed as it is added, so nothing here changes them.
export interface RoomProvidersView {
  on: { key: string; label: string }[];
}

// One thing under way for a room (docs/web.md, the room screen's list of what is under way): an asynchronous call the tool host keeps running with its
// wake for the room — a watch with how often its check runs, a reminder with the moment it waits for, or any other call
// by its tool's name — or background work a supervisor's program still runs for the room, a subagent, a shell command,
// or any other kind by the name the program gives it as its `tool`. Its id is unique within its source and names it to
// the room's acts. It carries the note it was set or launched with, the agent it wakes or runs on, when it started, in
// epoch milliseconds, and what may be done to it.
export interface BackgroundCall {
  id: string;
  kind: "watch" | "reminder" | "call" | "subagent" | "shell";
  tool: string;
  note: string | null;
  everySeconds: number | null;
  until: number | null;
  agent: string | null;
  startedAt: number;
  // Whether it may be stopped, and what a stop ends: the line alone, or the supervisor's program with every background
  // task of that supervisor, in every room; null where nothing stops it from here.
  stop: "alone" | "program" | null;
  // Whether what it wrote may be read.
  output: boolean;
}

export interface BackgroundView {
  calls: BackgroundCall[];
}

// What a stop ended, as the list named each before it ended: the line asked first, then whatever its end took with it,
// the other background tasks of a supervisor whose program ended among them.
export interface BackgroundStopped {
  ended: Pick<BackgroundCall, "id" | "kind" | "tool" | "note">[];
}

// What background work wrote, its last lines or the whole of it: whether lines stand before those given, and whether it
// still runs.
export interface BackgroundOutput {
  lines: string[];
  more: boolean;
  running: boolean;
}

// One supervisor a room may be told to call, by its registration name and the name it is called by on screen.
export interface RoomSupervisorOption {
  name: string;
  label: string;
}

// The supervisors a room names, as the receiver holds them, in name order, with the ones it may still be told to
// call: who answers the room. Empty is the setting left unset, which hands the room to the default answerer. The
// candidates are the supervisors the deployment registers less the ones already standing in the room.
export interface RoomSupervisorsView {
  supervisors: string[];
  candidates: RoomSupervisorOption[];
  // Every supervisor standing in the room, named or by its own account, the ones turned off among them.
  standing: RoomSupervisorStanding[];
  // Why a supervisor whose own account is not in the room cannot answer it in the owner's account, or null where it
  // can (the receiver's `ownerVoice`).
  ownerVoice: RoomOwnerVoice | null;
}

// Why the owner's account cannot answer a room on one of its chat services, by the service's name in the pack:
// the service's mode for the owner's account does not stand, the service reads the room in the owner's account
// alone, or the room's avatar mode is off.
export interface RoomOwnerVoice {
  why: "service-down" | "read-only" | "avatar-off";
  service: string;
}

// A supervisor standing in a room (the receiver's `docs/wake.md`, 「Who reaches the session」): its name and label,
// whether the room names it, whether its own account is one of the room's members, whether it answers there, and
// the account its words go out in: its own, the owner's, or none in a room on the console's record alone, where its
// words stand under its own name.
export interface RoomSupervisorStanding {
  name: string;
  label: string;
  named: boolean;
  byAccount: boolean;
  on: boolean;
  voice: "own-account" | "owner-account" | "record" | "none";
  // Why the supervisor has no voice in the room, as the receiver's code says it, where `voice` is `none`; null otherwise.
  voiceless: string | null;
}

// A supervisor turned off or on in a room, as the receiver now holds it.
export interface RoomSupervisorAnswering {
  name: string;
  on: boolean;
}

// A room's list of supervisors as its write answers it: the names the receiver now holds, in its order.
export interface RoomNamedSupervisors {
  supervisors: string[];
}

// The pinned order as it stands once a room was pinned or let go: the room numbers, first to last.
export interface PinnedRooms {
  rooms: number[];
}

// What the removal took, and anything it could not remove.
export interface RoomRemovalAnswer {
  chat: number;
  taken: RoomRemovalRows[];
  cleared: RoomRemovalRows[];
  pictures: string[];
  settings: string[];
  folders: { path: string }[];
  copies: RoomRemovalCopy[];
  left: string[];
}

export interface MessagePage {
  messages: ArchivedMessage[];
  judgements: JudgementMark[];
  hasMore: boolean;
}

// What a room's messages hold, as the room information collects them a kind to a tab (docs/web.md, the room screen's room information): pictures and videos,
// files, web addresses, sounds that are no voice note, and voice notes. The receiver names the same kinds.
export const ROOM_HOLDINGS = ["media", "file", "link", "music", "voice"] as const;
export type RoomHolding = (typeof ROOM_HOLDINGS)[number];

// One page of a room's messages holding a kind, oldest first, and whether older ones stand before it.
export interface RoomHoldingPage {
  messages: ArchivedMessage[];
  hasMore: boolean;
}

// Where a room's line begins: the names of the chat services its past comes over from, where the road it is answered on
// reads a room's past back; none elsewhere, so its oldest message is the conversation's start; null where the receiver
// could not say (docs/web.md, the room screen's 「Where a room's line begins」).
export interface RoomPast {
  readers: string[] | null;
}

// What one round of a room spent and did, read once the page carrying its last answer has landed (docs/web.md, the
// room screen's chip line): the answer the room asked about it by, and the round's figures. `settled` is true once
// every run of the round has closed, since a round's usage is only booked as its runs close.
export interface RoundFiguresOf {
  messageId: ExactMessageId;
  round: string;
  settled: boolean;
  spend: RoundSpend | null;
  actions: RunActionsRef | null;
}

export interface RoomRoundFigures {
  items: RoundFiguresOf[];
}

// One picture a room holds, as the picture viewer walks the room's pictures.
export interface RoomPicture {
  messageId: ExactMessageId;
  // The picture's place among the pictures of its message, the first at 0.
  place: number;
  // The album it went out in, by the number of the album's first picture; null for a picture sent alone.
  album: ExactMessageId | null;
  senderName: string;
  sentAt: number;
  // The message's words as the archive holds them, its picture mark included.
  text: string;
  // What the kept file is, or null where the file is no longer kept.
  file: { name: string; bytes: number; type: string } | null;
}

// A stretch of a room's pictures in the room's order, with where it stands among all of them.
export interface RoomPicturePage {
  pictures: RoomPicture[];
  // Whether the room holds more past the stretch, on the side it was asked for.
  hasMore: boolean;
  // How many of the room's pictures stand before the first of the stretch, and how many it holds.
  before: number;
  total: number;
}

// What one web address in a room's message shows of itself. The page's picture is fetched by the
// console's own server and named here only by whether there is one.
export interface LinkPreview {
  // The address's place among the message's previewed addresses, which is how its picture is asked for.
  index: number;
  url: string;
  host: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  image: boolean;
}

// Where a day of a room begins: the first message said that day or after it. Null where nothing
// was said from that day on.
export interface RoomDayStart {
  start: { messageId: ExactMessageId } | null;
}

// Where a phrase stands in the whole of a room: every message carrying it, oldest first.
export interface RoomHits {
  messageIds: ExactMessageId[];
}

export interface JudgementPage {
  judgements: Judgement[];
  hasMore: boolean;
}

// What the receiver did with what the owner typed: it said it in the room under their name, and
// the room's record now holds it under this number.
export interface SentMessage {
  messageId: ExactMessageId;
}

// What the signed-in person's act on a message answers: the message as the record now holds it, by its number, which
// the screen reads again rather than trusting the row it acted from.
export interface MessageAct {
  messageId: ExactMessageId;
  // The chat services the act did not reach, though the record keeps it; none where it reached every one.
  notCarried?: NotCarried[];
}

// Where a forwarded copy was kept: the room it went into and the message the room now holds there.
export interface ForwardedMessage {
  room: number;
  messageId: ExactMessageId;
}

// A room's pinned message as the top bar's button reads it (the receiver's `docs/api.md`, 「Messages」): what it says,
// who said it, and when it was pinned, in unix seconds.
export interface PinnedMessage {
  messageId: ExactMessageId;
  senderName: string;
  text: string;
  pinnedAt: number | null;
}

export interface RoomPins {
  items: PinnedMessage[];
}

// The stickers the record keeps, each by its emoji: the deployment's set, which the console offers as it is.
export interface StickerSet {
  items: string[];
}

// What a send's key came to, as the screen asks for it while it checks a send that ran late: the
// answer it went out with, the refusal that came instead, a send still going, or no record of it.
export type SendOutcomeRecord<T> =
  | { state: "answered"; answer: T }
  | { state: "going" }
  | { state: "unknown" };

// How long the window the chat agent keeps in one room has left to run, in whole seconds from the moment the
// console answered; nought where none is open (the receiver's docs/wake.md).
export interface RoomWindow {
  openFor: number;
}

// One of a room's members (docs/web.md, the room screen's members entry), by either road: one its chat service read,
// with the person number the room's lines carry where one was given, their name and status line, and the console
// account they are where that number is linked to a user who may sign in; or an account let into the room in the
// console, by its account's name. `inConsole` says the account is a member in the console, so it may leave or be
// taken out there. `muted` is the room's do-not-wake setting of the member, which stills the waking of a supervisor
// on their words there; it is told only where this reader may change it, and is none where the member has no number
// of their own for the receiver to mute or the receiver answers no mute read. Nothing else is told of a member the
// platform does not know. `face` is the number the member's profile photo is looked up under: their person number, or
// for an account let in without one the account's first sender. `supervisor` is the supervisor whose bot account the member is, matched by the number that
// account stands under, none for anyone else.
export interface RoomMember {
  person: number | null;
  face: number | null;
  name: string;
  status: string | null;
  account: string | null;
  inConsole: boolean;
  muted: boolean | null;
  supervisor: RoomSupervisorStanding | null;
}

// What a room's chat service gave of its members (docs/web.md, the room screen's members entry): its list, or none
// with no failure, since no chat service carries the room or its chat service lists no members.
export type RoomChatMembers = "listed" | "no-service" | "unlisted";

// What the reader may do to a room's members: let people in, which every member who writes in a room the console made
// may, and take members out, which the room's opener, a head of the opener's unit and the administrator may; whether a
// messenger carries the room, which then takes its people from the messenger; and whether a member leaves it, which no
// one does from a person's own one-to-one room with an agent (docs/web.md, the room screen's section on opening a room
// and letting people in).
export interface RoomEntry {
  letIn: boolean;
  takeOut: boolean;
  messenger: boolean;
  leaves: boolean;
}

// Whether the reader governs a room, as the receiver judges it: a leader of it, a head of a leader's unit or of a unit
// leading it, or the administrator in a room no account and no unit leads (docs/web.md, 「Access」).
export interface RoomGovernance {
  governs: boolean;
}

// A room's avatar mode (docs/web.md, the room information's avatar mode): whether a supervisor's words may go out in a
// person's own messenger account in the room, and whether a chat service carries the room at all, which a room on the
// record alone has none of.
export interface RoomAvatarMode {
  on: boolean;
  chatService: boolean;
}

// A room's members, what its chat service gave of them, what the reader may do to them, whether the reader may
// change the members' do-not-wake setting in the room, and the supervisors standing in the room as the receiver
// answers them, none where it does not, less the ones whose bot is among the members, which the tab lists after the
// people marked as supervisors.
export interface RoomMembersView {
  members: RoomMember[];
  chatMembers: RoomChatMembers;
  entry: RoomEntry;
  mayMute: boolean;
  supervisors: RoomSupervisorStanding[];
}

// A person a text names: the span of the words that stands for them, in UTF-16 units, and the number their chat
// service knows them by.
export interface TextMention {
  offset: number;
  length: number;
  person: number;
}

// One person the input box offers an @: the name the room shows them by, their number in the room's messenger where
// the chat service gave one, the console account they are where the account service knows one, and the number their
// picture is looked up under.
export interface RoomMentionPerson {
  name: string;
  person: number | null;
  face: number | null;
  account: string | null;
}

// Whom a room offers an @ (docs/web.md, the room screen's section on mentions): every person its chat service lists
// and every account let into it, the supervisors' own bot accounts left out, since a supervisor is offered as itself.
export interface RoomMentionable {
  people: RoomMentionPerson[];
}

// One room, counted: the messages kept for it, the session kept for the room, and the runs made for it.
export interface RoomSpeaker {
  name: string;
  messages: number;
}

export interface RoomStats {
  chatId: number;
  messages: number;
  // What the room is made of: the people's messages, and each agent's under its own block.
  fromPeople: number;
  speakers: number;
  firstAt: number | null;
  lastAt: number | null;
  // When an agent last said something in the room, which is not the same as the last message.
  lastAnswerAt: number | null;
  // Who talks most, biggest first. No agent is among them: an agent answers, it does not talk.
  top: RoomSpeaker[];
  // Messages by the hour of the day, Seoul time, twenty-four of them starting at midnight.
  byHour: number[];
  // The room's own agents (docs/web.md, the room's session section), its designated ones first.
  agents: RoomAgentStats[];
}

// One agent of a room: what it said there and the session it answers the room from.
export interface RoomAgentStats {
  agent: string;
  // How the room calls it; null for an agent row that carries no label.
  label: string | null;
  messages: number;
  lastAnswerAt: number | null;
  // The session it keeps for this room, when it holds one.
  sessionMode: AgentMode | null;
  model: string | null;
  // What actually answered most recently. This may name another mode even when the Claude
  // session fields above describe the primary line; Codex threads live in fallback_sessions.
  lastMode: AgentMode | null;
  lastModel: string | null;
  lastEffort: string | null;
  // Its runs in this room and what they cost, each null where no unit counts them by room.
  runs: number | null;
  contextTokens: number | null;
  lastRunAt: number | null;
  weekTokens: number | null;
  totalTokens: number | null;
}

// What the console is answered with when it sends attachments: what each file became, and what
// stopped the ones that did not go. A send that stopped halfway is never retried whole, so what
// landed has to come back named.
export interface SentAttachments {
  sent: { name: string; messageId: ExactMessageId }[];
  failed: { name: string; reason: string }[];
  // The files the receiver took but did not answer for in time: they may well have gone, so they are
  // watched for in the room rather than called failed.
  checking: { name: string }[];
}

// The home, cache-siren, deployment and database screens' shapes.

// What moved the prefix a request lost, where the agency has it on record. The siren can tell that a prefix
// moved and never what moved it; this is the agency's side of that answer, matched to the request by the moment
// it happened in.
export interface SirenCause {
  // A document a session reads was written, the code went live, or the line a session is opened on moved with it.
  why: "reload" | "deploy" | "launch";
  // The document, or the commit, or the part of the line that moved.
  detail: string;
  at: number;
}

// One request as the cache siren saw it: which session made it, on what model, whether it went to the cache or
// burned new tokens, and how loud that is.
export interface SirenEvent {
  // The siren's own event number, which only grows and carries on across restarts.
  seq: number;
  // The second the request was made, which carries a press on the row to the place in the agent's log where
  // that request stands, and which the screen writes as a clock; null where the feed is too old to carry it.
  atSeconds: number | null;
  project: string;
  session: string;
  // Which agent made the request, by its registration name. A request the console has no ground to name one
  // for says nothing rather than guessing.
  agent: string | null;
  // The harness the request went out on, as the siren names it; null for a siren's own row, which a harness
  // did not make.
  mode: AgentMode | null;
  model: string;
  kind: string;
  level: string;
  note: string;
  // Why the prefix moved, where this request lost one and a move is on record in the gap before it.
  cause: SirenCause | null;
  newTokens: number;
  readTokens: number;
}

// The siren's own switch, the cache lifetime it assumes and the new tokens that make a cold or growth request
// red: the three settings `GET /settings` answers.
export interface SirenSettings {
  armed: boolean;
  ttlMs: number;
  threshold: number;
}

// The siren itself: whether it is up, the sums it keeps over its window, and how much new token has gone out
// lately — the last ten minutes a minute at a time, and the last one alone, both counted from the events it
// hands back. It keeps no quota source and no count of the files it watches, so the screen carries neither.
export interface SirenWatch {
  reachable: boolean;
  // When the sums start: the oldest event the siren holds.
  since: number | null;
  newLastMinute: number;
  perMinute: number[];
  // The sessions that saw a request in the last half hour.
  sessions30m: number;
  // The sirens raised over the window, and the sums the siren keeps over it.
  sirenCount: number;
  // Cached tokens over cached and new tokens, 0 to 1; null with neither.
  cacheShare: number | null;
  coldCount: number;
  settings: SirenSettings;
  events: SirenEvent[];
  // Whether the siren held more events than the screen asked for. It keeps a ring rather than a history, so
  // this says a reader who has scrolled to the foot has reached the end of what there is.
  hasMore: boolean;
}

// One table of the console's database, as the DB screen lists them. A table that keeps no row number has no
// hidden number to open a row by.
export interface DbTable {
  name: string;
  rows: number;
  hasRowid: boolean;
}

// One column, as the database describes it, and whether this console withholds its values.
export interface DbColumn {
  name: string;
  type: string;
  required: boolean;
  primaryKey: boolean;
  masked: boolean;
}

// One value in a row. A long one arrives cut, and says how long the whole of it is, so the screen never shows
// a shortened value as though it were the value.
export interface DbCell {
  text: string;
  cut: boolean;
  length: number;
  // A JSON object or list: its shape, how many fields or members it holds, the first of its field names, and the
  // value itself where it was read whole. A screen stands it as what it holds, never as its text.
  shape?: "object" | "list";
  count?: number;
  keys?: string[];
  json?: unknown;
}

// SQL NULL is nothing rather than empty, so it stands as nothing here too.
export type DbValue = DbCell | null;

// One row, with the number the table knows it by where it keeps one; that number is what the whole of a row is
// asked for by.
export interface DbRow {
  rowid: number | null;
  cells: DbValue[];
}

// One page of one table: what the table is made of, what it was created as, the page itself and how many rows
// the whole table has under the same search.
export interface DbPage {
  table: string;
  columns: DbColumn[];
  ddl: string;
  rows: DbRow[];
  total: number;
  page: number;
  pageSize: number;
  ms: number;
}

// What a typed query answered with. The columns are the query's own, so they are names alone; `cut` says the
// answer stopped at the row cap rather than at the end of the answer.
export interface DbResult {
  columns: string[];
  masked: boolean[];
  rows: DbRow[];
  cut: boolean;
  ms: number;
}

// One row of one table with nothing left out: every column the table has, and the whole of each value.
export interface DbRowDetail {
  columns: DbColumn[];
  row: DbRow | null;
}

// One commit a deployment carried, as the title bar reads it from the deploy log and the repository's own log.
export interface DeployCommit {
  commit: string;
  subject: string;
  // The item its subject or the deployed record names, which the popover opens in the TODO panel.
  todoId: number | null;
}

/**
 * How a run ended, as the console tells it (docs/web.md, 「Deployment in the title bar」): live; put back after it
 * failed; failed, at a stage the testbed judged or with its process gone unasked; refused before it began; or
 * withdrawn, its unit stopped on request before it ended.
 */
export type DeployEnd = "live" | "unchanged" | "rolled-back" | "failed" | "refused" | "withdrawn";

// A deployment as the title bar reads it (docs/web.md, 「Deployment in the title bar」), out of the testbed's
// progress record. A run whose process went without ending its record is cut off, and its end is the record's
// last write.
export interface DeployRunView {
  /** The unit whose run it is, by its deploy root's folder name; none for a reader not told it. */
  unitName: string | null;
  phase: "running" | "ended" | "cut";
  startedAt: number;
  endedAt: number | null;
  /** How it ended; null while it runs. */
  end: DeployEnd | null;
  commit: string | null;
  /** The live commit, which already contains this run's own, where the run laid nothing down; none otherwise. */
  containedIn?: string | null;
  /** The commits it brings live, oldest first: those since the deploy line before it, which its popover lists and a
   * TODO row is carried by. */
  brings: DeployCommit[];
  /** Every stage the run means to pass, in order. */
  plan: DeployStage[];
  stages: { stage: DeployStage; at: number }[];
  /** The heavy steps ended so far, each with the stage it ended in and, for a part of its stage, which part. */
  steps: DeployStep[];
  /** The steps of the stage under way still to come, in order. */
  ahead: DeployStepAhead[];
  /** The heavy step under way, with when it began. */
  running: DeployStepUnderWay | null;
}

// What `/api/deploy` hands a tab. A member is told only of a run under way and of the release, and `detailed`
// says the rest was left out.
export interface DeployView {
  /** The build the console server runs, which a page older than it compares its own with. */
  release: string;
  detailed: boolean;
  run: DeployRunView | null;
  /** Every run under way, each with the commits it brings live, for the rows whose item one of them carries. */
  runs?: DeployRunView[];
  /** The deployments waiting their turn in the testbed's deployment line, the one begun first first. */
  line?: DeployWaiting[];
  hold: DeployHold | null;
}

/** A deployment started and waiting its turn in the testbed's deployment line, before it writes its progress record. */
export interface DeployWaiting {
  /** The unit it deploys, by its deploy root's folder name, as a run is named. */
  unitName: string;
  /** The user unit it stands in, whose journal says where it waits. */
  unit: string;
  /** The whole commit it asks for, as the testbed reads it; none where its ticket names none. */
  commit: string | null;
  /** When it asked, in milliseconds. */
  since: number;
  /** The commits it would bring live, oldest first: from the release its root has live to its commit. */
  brings: DeployCommit[];
}

/** One line of the deployment unit's journal. */
export interface DeployLogLine {
  at: number;
  text: string;
}

/** What an ask on a supervisor's session came to (docs/web.md, 「A supervisor's session handed over or reset」):
 * `asked`, the handover or reset is on its way; `none`, the agent holds no session there to act on. */
export type SessionActOutcome = "asked" | "none";

/** The answer of a session's handover or reset. */
export interface SessionActAnswer {
  outcome: SessionActOutcome;
}

// A voice saved for the signed-in account (docs/web.md, 「Settings」, the voice section): claimed in a live talk, with
// the seconds of speech it was learnt from and when its owner consented, in milliseconds.
export interface VoicePrint {
  key: string;
  name: string;
  seconds: number;
  consentedAt: number;
}
