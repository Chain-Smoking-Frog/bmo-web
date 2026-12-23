// The shapes of rooms, their messages and what stands in a room.

import type { AgentMode } from "./agent-shapes";
import type { TokenSplit } from "./usage-shapes";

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
  // As on the quoted message (`ArchivedMessage.literal`).
  literal?: boolean;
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
  // Whether a media mark at the head of the text is only words its writer typed, on a line that carried nothing.
  literal?: boolean;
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

// The reader's own BMO beside the room: whether the entry for it stands in this room's menu at all, and the
// supervisor, its label, and the room it answers the reader alone in; those all null where the reader has none
// (docs/web.md, the room screen's overlay).
export interface RoomOverlay {
  stands: boolean;
  supervisor: string | null;
  label: string | null;
  room: number | null;
}

// Which chat is the owner's own, as this app itself knows it. The bot's health answer carries
// the same number, and this one is here for the screens that have to be drawn before any answer
// of the bot's has come back.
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
