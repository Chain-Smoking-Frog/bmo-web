import { CAPTION_LENGTH, MESSAGE_LENGTH } from "#shared/config";

import type { ArchivedMessage, ExactMessageId, Quote, SendOutcomeRecord, SentMessage, TextMention } from "#shared/types";
import type { PickedFile } from "./attachments";

// One message handed to the bot and not yet standing in the archive. It goes into the feed the
// moment send is pressed, and what becomes of it is written on it. A send another try of its key is
// still carrying is checking: it may well have gone, so it waits for the archive or its key, not for a
// resend. A send that met no bot, or no app, is waiting: it goes again by itself once one answers, however
// long that takes, unless the owner deletes it.
export type OutboxState = "sending" | "waiting" | "checking" | "failed";

export interface OutboxItem {
  key: string;
  // The key the send it goes in carries, the same on every try of it, so the app hands it to the bot
  // once (docs/web.md, the room screen's section on a send going once). The messages of one press share it, since they go as one send.
  sendKey: string;
  // The words, or — for a file — the caption that goes with it.
  text: string;
  // The people the words name, each the span of them that stands for the person, which the room's chat service makes a
  // mention (docs/web.md, the room screen's section on mentions).
  mentions: TextMention[];
  file: PickedFile | null;
  // When it was put up, in seconds, which is where it stands in the feed.
  startedAt: number;
  state: OutboxState;
  // Why it did not go, in the words the console says it in.
  reason: string | null;
  // What the bot numbered it, once the send has answered.
  messageId: ExactMessageId | null;
  // The message it answers or quotes, when it does. It stays on the row, so sending it again is the
  // same reply.
  reply: Quote | null;
}

// A key no other row or send of any browser will draw. It is drawn from the browser's random source
// rather than its UUID maker, which a page served over plain HTTP does not have.
export function freshKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// What one press of send puts up: the words as one message, or one message a file, the first
// of them carrying the words as its caption — which is exactly what the send itself does. A reply
// is the first message's, the one the words go with.
export function outboxOf(text: string, files: readonly PickedFile[], now: number, reply: Quote | null = null, mentions: readonly TextMention[] = []): OutboxItem[] {
  const sendKey = freshKey();

  if (files.length === 0) {
    return text === "" ? [] : [item(text, mentions, null, now, reply, sendKey)];
  }

  // A file's caption names nobody: the spans stay with words sent alone.
  return files.map((file, at) => item(at === 0 ? text : "", [], file, now, at === 0 ? reply : null, sendKey));
}

function item(text: string, mentions: readonly TextMention[], file: PickedFile | null, now: number, reply: Quote | null, sendKey: string): OutboxItem {
  return {
    key: `out-${freshKey()}`,
    sendKey,
    text,
    mentions: [...mentions],
    file,
    startedAt: now,
    state: "sending",
    reason: null,
    messageId: null,
    reply
  };
}

/** The messages a line names by their numbers: the one it went out as and the one it answers. */
export function namedMessages(line: Pick<OutboxItem, "messageId" | "reply">): ExactMessageId[] {
  return [line.messageId, line.reply?.messageId ?? null].filter((id) => id !== null);
}

/** A line whose room was given another number, with each message it names under its number there. */
export function renumbered<Line extends Pick<OutboxItem, "messageId" | "reply">>(line: Line, numbers: ReadonlyMap<ExactMessageId, ExactMessageId>): Line {
  const now = (id: ExactMessageId): ExactMessageId => numbers.get(id) ?? id;

  return {
    ...line,
    messageId: line.messageId === null ? null : now(line.messageId),
    reply: line.reply === null ? null : { ...line.reply, messageId: now(line.reply.messageId) }
  };
}

export function withSent(items: readonly OutboxItem[], key: string, messageId: ExactMessageId): OutboxItem[] {
  return items.map((held) => (held.key === key ? { ...held, messageId, reason: null, state: "sending" } : held));
}

export function withFailed(items: readonly OutboxItem[], key: string, reason: string): OutboxItem[] {
  return items.map((held) => (held.key === key ? { ...held, state: "failed", reason } : held));
}

export function withChecking(items: readonly OutboxItem[], key: string): OutboxItem[] {
  return items.map((held) => (held.key === key ? { ...held, state: "checking", reason: null } : held));
}

// The rows checked by asking their key: words, whose send answers with the one message they went out
// as. A file send answers file by file, and a file still checking is watched in the archive alone.
export function keyChecks(items: readonly OutboxItem[]): OutboxItem[] {
  return items.filter((held) => held.state === "checking" && held.file === null);
}

// What a checked row's key came to, written on the row: the message it went out as makes it sent, so the
// archived message takes its place by number. A key no record stands under is a send that did not go — the
// bot did not take it, or refused it — so the row goes again under that same key, and meets the refusal again
// where there was one. A send still going leaves it checking.
export function withKeyOutcome(items: readonly OutboxItem[], key: string, outcome: SendOutcomeRecord<SentMessage>): OutboxItem[] {
  const held = items.find((one) => one.key === key);

  if (held === undefined || held.state !== "checking") {
    return [...items];
  }

  if (outcome.state === "answered") {
    return withSent(items, key, outcome.answer.messageId);
  }

  return outcome.state === "unknown" ? items.map((one) => (one.key === key ? { ...one, state: "sending" } : one)) : [...items];
}

// Sending it again is the same message once more: the failure and the number it never got are
// forgotten, and it stands as it did when it was first put up. It is a send of its own, so it takes a
// key of its own: the key it went under answers with what became of it then.
export function withResending(items: readonly OutboxItem[], key: string): OutboxItem[] {
  return items.map((held) =>
    held.key === key
      ? { ...held, sendKey: freshKey(), state: "sending", reason: null, messageId: null }
      : held
  );
}

// Rows that found no bot to take them: they wait, and go again once one answers.
export function withWaiting(items: readonly OutboxItem[], keys: readonly string[]): OutboxItem[] {
  const waiting = new Set(keys);

  return items.map((held) => (waiting.has(held.key) ? { ...held, state: "waiting", reason: null } : held));
}

// Whether a row still has a send ahead of it: nothing has answered for it yet.
function unanswered(held: OutboxItem): boolean {
  return (held.state === "sending" || held.state === "waiting") && held.messageId === null;
}

// The send that goes next: the rows of the first unanswered row's send, in the order they stand. Sends
// go one at a time in the order they were pressed, so the room carries them in that order.
export function nextSend(items: readonly OutboxItem[]): OutboxItem[] {
  const first = items.find(unanswered);

  return first === undefined ? [] : items.filter((held) => held.sendKey === first.sendKey && unanswered(held));
}

// What a send that did not answer with a message comes to. A call this app never answered — a browser
// offline, an app stopped, a proxy answering in its place with a page of its own — or this app's 503
// of a bot that did not take it, or a login to be made again, is waiting: nothing went, and the same
// send goes again. This app's 504 is a send another try of its key is still carrying, checked for in the
// archive and by its key. Anything else this app said is the send refused.
export type SendOutcome = "waiting" | "checking" | "failed";

export function sendOutcome(error: unknown): SendOutcome {
  const failure = error as { statusCode?: unknown; data?: unknown } | null;
  const status = typeof failure?.statusCode === "number" ? failure.statusCode : null;
  // This app answers a refusal with its own error body; a proxy answers with a page.
  const ours = typeof failure?.data === "object" && failure.data !== null && "statusCode" in failure.data;

  if (status === null || status === 401 || (status === 503 && ours) || (status >= 500 && !ours)) {
    return "waiting";
  }

  return status === 504 ? "checking" : "failed";
}

// How long a waiting send rests before it goes again: a second, then twice as long each time, up to
// fifteen seconds — the bot's restart takes a few, and one that stays down is not asked in a flood.
export const SEND_RETRY_MAX_MS = 15_000;

export function sendRetryMs(tries: number): number {
  return Math.min(1000 * 2 ** Math.max(0, tries - 1), SEND_RETRY_MAX_MS);
}

export function without(items: readonly OutboxItem[], keys: readonly string[]): OutboxItem[] {
  const going = new Set(keys);

  return items.filter((held) => !going.has(held.key));
}

// How far before a row was put up an archived message may be dated and still be that row's own.
// The clock is the browser's and the date is Telegram's, and the two need not agree to the
// second.
const MATCH_SLACK_SECONDS = 10;

// Whether one archived message is what a row was standing for. It has to be the owner's own,
// from about when the row went up, and then: words are known by their words, and a file by the
// picture it left, with its caption when it had one. The archive files a photo's message a moment
// before it keeps the picture, so a photo is also known by a message with its caption that carries
// nothing yet: that message is the row's, and waits for its picture before it takes the row's place.
function matches(held: OutboxItem, message: ArchivedMessage, speakerId: number | null, sendCaption: string = held.text): boolean {
  // An agent's line is never the owner's, though in a room read through their own account it stands under their
  // number.
  if (message.agent === true || (speakerId !== null && message.senderId !== speakerId)) {
    return false;
  }

  if (message.sentAt < held.startedAt - MATCH_SLACK_SECONDS) {
    return false;
  }

  if (held.file !== null) {
    // Words too long for a caption went ahead of the file, and the file went bare.
    const caption = held.text.length > CAPTION_LENGTH ? "" : held.text;

    // A message whose picture is not kept yet carries its send's caption alone — the archive files the caption on
    // every picture of the send — so a message of other words is never taken for a picture.
    if (message.imagePath === null) return isPicture(held) && awaitingPicture(message) && (message.text === caption || message.text === sendCaption);

    return caption === "" || message.text === caption;
  }

  if (message.text === "") {
    return false;
  }

  // Words longer than one message went as several, and the first of them stands for the row.
  return held.text.length > MESSAGE_LENGTH
    ? held.text.startsWith(message.text)
    : message.text === held.text;
}

// The words a row's send carries, which stand on its first row.
function captionOf(items: readonly OutboxItem[], held: OutboxItem): string {
  return items.find((one) => one.sendKey === held.sendKey)?.text ?? held.text;
}

// A row that goes up as a picture, which the archive keeps as a message with its picture.
function isPicture(held: OutboxItem): boolean {
  return held.file !== null && expectsArchive(held);
}

// A message that carries nothing yet: no picture kept and no file, the way the archive files a photo's message
// before its picture is kept.
function awaitingPicture(message: ArchivedMessage): boolean {
  return message.imagePath === null && (message.attachments ?? []).length === 0;
}

// Which put-up messages the archive has caught up with, so the feed never shows one twice. The
// number the send answered with is one way: it is the archived message's own number wherever
// the room numbers a message once for everyone. In the owner's private chat it is not — their
// account and the bot number that conversation each for themselves — so what the archive
// carries is matched instead, and one archived message answers for one row and no more. A row
// that failed is nobody's message and stays where it is, and so is one no send has answered for yet:
// its send may still be waiting its turn, and the same words said a moment before are not it.
//
// The messages of one press go as one send, which the room carries as one album, so a send lands as
// a whole: once the archive carries any one of its rows, every row of it the bot answered for goes
// with it. Which archived picture a captionless row is matched with then decides nothing.
export function landedKeys(
  items: readonly OutboxItem[],
  messages: readonly ArchivedMessage[],
  speakerId: number | null
): string[] {
  return [...caughtUp(items, messages, speakerId, false)];
}

// Which put-up messages the feed stands no longer because the archive already carries them: the ones it has caught up
// with, and words whose send is still out but which the bot has already filed. The bot files the owner's words before
// it carries them on to the room's other providers and only then answers the send, so the archive can carry them while
// the send is still out (docs/web.md, the room screen's section on a message being sent). Such a row is known by what
// it carries under the owner's name, filed no earlier than a moment before it was pressed and taken by no other row; it
// stays on its way until its send answers, so the order sends go in and what becomes of one are untouched, and only its
// standing in the feed is given up. The pictures of one send still out give it up together, once the archive carries
// every one of them with its picture, so the line never splits into a part sent and a part going.
export function echoedKeys(
  items: readonly OutboxItem[],
  messages: readonly ArchivedMessage[],
  speakerId: number | null
): Set<string> {
  return caughtUp(items, messages, speakerId, true);
}

// The rows whose archived message has taken their place, by the message's number: the line's key, which the message
// keeps standing under from then on, so the one row stands for the whole of the message's life (docs/web.md, the
// room screen's section on a message being sent).
export function standingKeys(items: readonly OutboxItem[], messages: readonly ArchivedMessage[], speakerId: number | null): Map<ExactMessageId, string> {
  const landed = completeLandings(items, messages, speakerId, true);
  const down = caughtUp(items, messages, speakerId, true);
  const keys = new Map<ExactMessageId, string>();

  for (const held of items) {
    const messageId = down.has(held.key) ? landed.get(held.key) : undefined;

    if (messageId !== undefined && !keys.has(messageId)) keys.set(messageId, held.key);
  }

  return keys;
}

// The archived messages the feed does not stand yet because a row still standing stands for them: a photo's message
// whose picture the archive has not kept, and the messages of a send of pictures still out that the archive carries
// only part of. The row keeps their place until they take it whole.
export function heldMessages(
  items: readonly OutboxItem[],
  messages: readonly ArchivedMessage[],
  speakerId: number | null
): Set<ExactMessageId> {
  const landed = landings(items, messages, speakerId, true);
  const down = caughtUp(items, messages, speakerId, true);

  return new Set([...landed].filter(([key]) => !down.has(key)).map(([, messageId]) => messageId));
}

function caughtUp(items: readonly OutboxItem[], messages: readonly ArchivedMessage[], speakerId: number | null, echoes: boolean): Set<string> {
  const landed = completeLandings(items, messages, speakerId, echoes);
  const down = new Set<string>();

  for (const sendKey of new Set(items.map((held) => held.sendKey))) {
    const going = items.filter((held) => held.sendKey === sendKey && held.state !== "failed");

    if (going.some((held) => !unanswered(held) && landed.has(held.key))) {
      for (const held of going.filter((one) => landed.has(one.key) || !unanswered(one))) {
        down.add(held.key);
      }
    } else if (going.some((held) => landed.has(held.key)) && going.filter(expectsArchive).every((held) => landed.has(held.key))) {
      for (const held of going.filter((one) => landed.has(one.key))) {
        down.add(held.key);
      }
    }
  }

  return down;
}

// The landings whose message can take its row's place: a picture's only once the archive has kept the picture.
function completeLandings(items: readonly OutboxItem[], messages: readonly ArchivedMessage[], speakerId: number | null, echoes: boolean): Map<string, ExactMessageId> {
  const pictured = new Set(messages.filter((message) => message.imagePath !== null).map((message) => message.messageId));
  const pictures = new Set(items.filter(isPicture).map((held) => held.key));

  return new Map([...landings(items, messages, speakerId, echoes)].filter(([key, messageId]) => !pictures.has(key) || pictured.has(messageId)));
}

// How long before a send was pressed the archive may date the words the bot filed for it while the send is still
// out. The bot dates them as it takes the send, after the press, so the slack is only the two clocks' difference,
// and the same words said a moment earlier are not taken for them.
const ECHO_SLACK_SECONDS = 3;

// The archived message each row the archive has caught up with landed as, by its key: the rows the send numbered
// first, then the rows found by what the archive carried, then — where echoes are asked for — the words of a send
// still out, each taking a message no row took, or else one a row of its own send took: the files of one send are
// kept as one message, so the rows of a send share it.
function landings(items: readonly OutboxItem[], messages: readonly ArchivedMessage[], speakerId: number | null, echoes = false): Map<string, ExactMessageId> {
  const numbered = new Set(messages.map((message) => message.messageId));
  const taken = new Map<ExactMessageId, string>();
  const landed = new Map<string, ExactMessageId>();
  const answered = items.filter((held) => held.state !== "failed" && !unanswered(held));
  // How many picture rows each message has taken, which is never more than the pictures it carries.
  const pictured = new Map<ExactMessageId, number>();
  const room = (held: OutboxItem, message: ArchivedMessage): boolean =>
    !isPicture(held) || (pictured.get(message.messageId) ?? 0) < (message.pictureCount ?? 1);
  // A message no row took first, then one a row of the same send took with room left for this row.
  const found = (held: OutboxItem, fits: (message: ArchivedMessage) => boolean): ArchivedMessage | undefined =>
    messages.find((message) => !taken.has(message.messageId) && fits(message)) ??
    messages.find((message) => taken.get(message.messageId) === held.sendKey && room(held, message) && fits(message));
  const land = (held: OutboxItem, messageId: ExactMessageId): void => {
    taken.set(messageId, held.sendKey);
    landed.set(held.key, messageId);

    if (isPicture(held)) pictured.set(messageId, (pictured.get(messageId) ?? 0) + 1);
  };

  for (const held of answered) {
    if (held.messageId !== null && numbered.has(held.messageId)) {
      land(held, held.messageId);
    }
  }

  for (const held of answered) {
    if (landed.has(held.key)) {
      continue;
    }

    const said = found(held, (message) => matches(held, message, speakerId, captionOf(items, held)));

    if (said !== undefined) {
      land(held, said.messageId);
    }
  }

  if (!echoes || speakerId === null) {
    return landed;
  }

  for (const held of items) {
    if (!unanswered(held) || !expectsArchive(held)) {
      continue;
    }

    const said = found(held, (message) => message.sentAt >= held.startedAt - ECHO_SLACK_SECONDS && matches(held, message, speakerId, captionOf(items, held)));

    if (said !== undefined) {
      land(held, said.messageId);
    }
  }

  return landed;
}

// A picture on its way that the archive has caught up with: the preview the row was drawing and the
// archived message that takes its place, which draws that preview until its own copy has loaded
// (docs/web.md, 「What arrives comes in at the end」).
export interface LandedPicture {
  messageId: ExactMessageId;
  // The picture's place among the pictures of its message: a send of several pictures is one message, which keeps
  // them in the order they were sent.
  place: number;
  previewUrl: string;
}

export function landedPictures(items: readonly OutboxItem[], messages: readonly ArchivedMessage[], speakerId: number | null): LandedPicture[] {
  const landed = completeLandings(items, messages, speakerId, true);
  const down = caughtUp(items, messages, speakerId, true);
  const places = picturePlaces(items, (held) => landed.get(held.key));

  return items.flatMap((held) => {
    const messageId = down.has(held.key) ? landed.get(held.key) : undefined;
    const previewUrl = held.file?.previewUrl ?? null;

    return messageId === undefined || previewUrl === null ? [] : [{ messageId, place: places.get(held.key) ?? 0, previewUrl }];
  });
}

// Each picture's place among the pictures that went out in the same message, by the row's key, in the order the
// rows were sent.
export function picturePlaces(items: readonly OutboxItem[], messageOf: (held: OutboxItem) => ExactMessageId | null | undefined): Map<string, number> {
  const counted = new Map<ExactMessageId, number>();
  const places = new Map<string, number>();

  for (const held of items.filter(isPicture)) {
    const messageId = messageOf(held);

    if (messageId !== null && messageId !== undefined) {
      const place = counted.get(messageId) ?? 0;

      places.set(held.key, place);
      counted.set(messageId, place + 1);
    }
  }

  return places;
}

// How long a message that went may stand as still going, in seconds. Nothing hangs on this in
// the ordinary run of things — the archived message arrives in a second or two and takes the
// row's place — but no row is left standing for ever because its message never came.
export const OUTBOX_GRACE_SECONDS = 30;

// Whether the archive keeps a message of its own for this one. Words and pictures are archived
// as messages; a file of any other kind reaches the room, and the room's record of it is the
// file itself, so no row will ever come back for it.
export function expectsArchive(item: OutboxItem): boolean {
  return item.file === null || item.file.file.type.startsWith("image/");
}

// Which put-up messages the feed is done with: the ones the archive has caught up with, the
// ones that went but leave the archive no message to catch up with, and — as a last resort —
// the ones that went so long ago that waiting for a row is waiting for nothing.
export function settledKeys(
  items: readonly OutboxItem[],
  messages: readonly ArchivedMessage[],
  speakerId: number | null,
  now: number
): string[] {
  const settled = new Set(landedKeys(items, messages, speakerId));

  for (const held of items) {
    if (held.state !== "sending" || held.messageId === null) {
      continue;
    }

    if (!expectsArchive(held) || now - held.startedAt >= OUTBOX_GRACE_SECONDS) {
      settled.add(held.key);
    }
  }

  return [...settled];
}

// When, in seconds, the first row still standing for a message that went has stood out its grace,
// or null where none is waiting on one. The feed is settled again then, archive read or not, so a
// row never outstays its grace for want of something new arriving.
export function graceEndsAt(items: readonly OutboxItem[]): number | null {
  const ends = items
    .filter((held) => held.state === "sending" && held.messageId !== null)
    .map((held) => held.startedAt + OUTBOX_GRACE_SECONDS);

  return ends.length === 0 ? null : Math.min(...ends);
}

// The previews a browser was holding for the rows that are going.
export function previewsOf(items: readonly OutboxItem[], keys: readonly string[]): string[] {
  const going = new Set(keys);

  return items
    .filter((held) => going.has(held.key) && held.file?.previewUrl != null)
    .map((held) => held.file?.previewUrl ?? "");
}
