import { describe, expect, test } from "bun:test";

import "../../support/nitro";
import marks from "../../../apps/web/i18n/data/ko.yaml";
import { wording } from "../../../apps/web/shared/wording";
import { rawNumber } from "../../support/raw-number";
import { answer, standIn } from "../../support/units";

// A room as the receiver keeps it, read from a stand-in receiver into the shapes the room screen draws: the rooms
// with the owner's own named by the chat agent, a page whose senders are matched against the room's answering
// agents, the files a message carried with whether each can be received, and the expressions and formats its words
// were sent with, read of the metadata for a message that carries files or is not an agent's answer, a reply
// carrying what it answers, and no judgements beside a page.

// The marks the service's own lines opened with in rows kept before such a line was kept as a fixed line.
const NOTICE_MARKS = (marks as { marks: { notice: string[] } }).marks.notice;

const message = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  room: -7,
  senderId: 11,
  senderName: "person-a",
  sentAt: 1_790_000_000_000 + id,
  text: `words ${id}`,
  imagePath: null,
  replyToMessageId: null,
  answerSeconds: null,
  round: null,
  album: null,
  via: null,
  files: [],
  ...over
});

// A working round's thinking as the record keeps it: the agent's line under the thinking kind, and a person's words
// that claim the kind, which no agent sent.
const thought = message(6, { senderId: 22, senderName: "agent-a", agentName: "agent-a", kind: "thinking", text: "weighing the room's words" });

// One person, numbered twice: the two chat services' numbers the console's account joins, each line filed under the
// name that service knew them by, and a reply of theirs answering the other number's line.
const QUOTED_ONE = 61;
const QUOTED_TWO = 62;
const quotedPage = [
  message(1, { room: -26, senderId: QUOTED_ONE, senderName: "carol-chat-a" }),
  message(2, { room: -26, senderId: QUOTED_TWO, senderName: "Carol Kim", replyToMessageId: 1 }),
  message(3, { room: -26, senderId: QUOTED_TWO, senderName: "Carol Kim", replyToMessageId: 1, quotedPassage: "ords" }),
  message(4, { room: -26, senderId: QUOTED_TWO, senderName: "Carol Kim", replyToMessageId: 1, quotedPassage: null })
];

// A room that calls its members by names the owner set: the account's person under one of its two numbers, and a
// number no account holds. Each line is filed under the name its sender gave themselves.
const ROOM_NAMED_NUMBER = 63;
const named = [
  message(1, { room: -30, senderId: QUOTED_ONE, senderName: "carol-chat-a" }),
  message(2, { room: -30, senderId: QUOTED_TWO, senderName: "Carol Kim", replyToMessageId: 1, reactions: [{ emoji: "\u{1F44D}", by: String(ROOM_NAMED_NUMBER) }, { emoji: "\u{2764}", by: "64" }] }),
  message(3, { room: -30, senderId: ROOM_NAMED_NUMBER, senderName: "self-chosen", replyToMessageId: 1 }),
  message(4, { room: -30, senderId: 65, senderName: "self-chosen-b" }),
  message(5, { room: -30, senderId: ROOM_NAMED_NUMBER, senderName: "agent-a", agentName: "agent-a" })
];
const memberRoom = [{ person: QUOTED_ONE, name: "Hana", statusMessage: null }, { person: ROOM_NAMED_NUMBER, name: "Jihwan", statusMessage: "away" }, { person: null, name: "No number" }];
// A room whose chat service lists no members.
const unlisted = [message(1, { room: -31, senderId: ROOM_NAMED_NUMBER, senderName: "self-chosen" })];

const page = [
  message(1, { forwardedFrom: { room: -5, messageId: 3, senderName: "person-b" } }),
  message(2, { senderId: 22, senderName: "agent-a", agentName: "agent-a", answerSeconds: 4, round: "round:-7:1:1" }),
  message(3, { senderId: 22, senderName: "agent-a", agentName: "agent-a", text: `${NOTICE_MARKS[0]} restarting` }),
  message(4, {
    replyToMessageId: 1,
    files: [
      { kind: "audio", source: "bmo:voice", storedPath: "/kept/a.ogg", summary: null, collectedAt: 1 },
      { kind: "document", source: "notes.pdf", storedPath: null, summary: null, collectedAt: 2 },
      { kind: "photo", source: "p.jpg", storedPath: null, summary: null, collectedAt: 3 }
    ]
  })
];

// A room whose chat service numbers its messages past 2^53: two neighbours a JavaScript number reads as one.
const numberedHigh = ["3973025898369060353", "3973025898369060354"];

// A room whose messages carry a custom emoji, a sticker and a video, and one whose files cannot be listed.
const EMOJI = "\u{1F600}";
const drawn = [
  message(6, {
    room: -8,
    text: `hi ${EMOJI} there`,
    files: [
      { kind: "sticker", source: "emoji-123.webp", storedPath: "/kept/e.webp", summary: null, collectedAt: 1 },
      { kind: "sticker", source: "sticker.webp", storedPath: "/kept/s.webp", summary: null, collectedAt: 2 },
      { kind: "video", source: "clip.mp4", storedPath: "/kept/c.mp4", summary: null, collectedAt: 3 }
    ]
  }),
  message(7, { room: -8, files: [{ kind: "document", source: "lost.pdf", storedPath: null, summary: null, collectedAt: 4 }] }),
  // A sticker another chat service kept as a file under a name of its own, with no metadata, and one it handed over as
  // the message's picture under the sticker kind.
  message(8, { room: -8, text: "[Sticker]", kind: "sticker", files: [{ kind: "sticker", source: "item-1.emot_001.gif", storedPath: "/kept/g.gif", summary: null, collectedAt: 5 }] }),
  message(9, { room: -8, text: "[Sticker]", kind: "sticker", imagePath: "/kept/9.webp" }),
  // Two inline emoticons of one line, kept as one file, named by the metadata's emoticons.
  message(10, { room: -8, text: "(deco)(deco)", files: [{ kind: "sticker", source: "emoji-77.emot_002.png", storedPath: "/kept/d.png", summary: null, collectedAt: 6 }] })
];
// Words said on this side that a chat service did not take, as the receiver answers them, its own sentence beside the code,
// and words it took.
const held = [
  message(70, { room: -17, undelivered: [{ provider: "telegram", reason: "refused", code: "read-only", detail: "The bot is not in this room." }], readCount: 2 }),
  message(71, { room: -17, undelivered: [{ provider: "", reason: "no-road", code: null, detail: null }], readCount: null }),
  // One that took the words and left two files out: what did not go stands as data of its own.
  message(73, {
    room: -17,
    undelivered: [
      {
        provider: "teams",
        reason: "refused",
        code: "partly",
        detail: "Microsoft Teams took the message without: holiday.png, notes.txt.",
        files: [{ name: "holiday.png", bytes: 3145728 }, { name: "notes.txt" }]
      }
    ]
  }),
  message(72, { room: -17, undelivered: [], readCount: 0 }),
  message(74, { room: -17, undelivered: [{ provider: "telegram", reason: "refused", state: "held", unsure: true, resend: true }] })
];
// In the owner's own account: an answer the receiver named the agent and the voice on, one it named in the agent's own
// bot account, and the owner's own line under the same number, which it names no agent on.
const voiced = [
  message(20, { room: -9, senderId: 33, senderName: "person-owner", round: "round:-9:1:1", agentName: "agent-a", voice: "human-avatar" }),
  message(21, { room: -9, senderId: 33, senderName: "person-owner", agentName: "agent-a", voice: "bot-account" }),
  message(22, { room: -9, senderId: 33, senderName: "person-owner", round: "round:-9:1:2" })
];
// A one-to-one room read through the owner's own messenger account, where the voice agent answers in that account: the
// owner's line put in on the console, the line he typed in the messenger, the other person's, and the agent's answer
// sent through his account, filed under his number and the name the service sent it with, said last on the page.
const OWN_NUMBER = 55;
const throughOwn = [
  message(80, { room: -27, senderId: OWN_NUMBER, senderName: "person-owner", via: "record" }),
  message(81, { room: -27, senderId: OWN_NUMBER, senderName: "person-owner", via: "chat-a", readerAccount: 1 }),
  message(82, { room: -27, senderId: 56, senderName: "person-friend", via: "chat-a", readerAccount: 1 }),
  message(83, { room: -27, senderId: OWN_NUMBER, senderName: "sent-as", via: "chat-a", readerAccount: 1, round: "round:-27:1:1", agentName: "agent-a", voice: "human-avatar" })
];
// The same room's newest lines, none of them read through the account: the owner's console line and the agent's answer
// under the one number, which the receiver does not hold as the owner's in this room.
const consoleOnly = [
  message(90, { room: -28, senderId: OWN_NUMBER, senderName: "person-owner", via: "record" }),
  message(91, { room: -28, senderId: OWN_NUMBER, senderName: "sent-as", round: "round:-28:1:1", agentName: "agent-a", voice: "human-avatar" })
];
// A room's change in its members as the record files it, a fixed line under no sender of the room, and a person's
// words that read the same under no kind; then the service's stop as rows kept before it was kept as a fixed line
// hold it, its mark in each language it was written in, filed under a sender the room does not answer as.
const membership = [
  message(50, { room: -14, senderId: null, senderName: "agent-a", kind: "fixed-line", line: { code: "account-let-in", fields: { account: 4, by: 3 } }, text: "person-a let person-b in" }),
  message(51, { room: -14, text: "person-a let person-b in" }),
  ...NOTICE_MARKS.map((mark, at) => message(52 + at, { room: -14, senderId: 99, senderName: "service", text: `${mark} restarting` }))
];
// Lines a chat service handed over, kept as fixed lines beside the plain sentence it wrote: two the server's pack
// words, the first of them twice, one whose code it holds no sentence for, and a reply quoting the first.
const joinedLine = { code: "people-joined", fields: { people: [{ senderId: 11, name: "person-a" }], by: { senderId: 12, name: "person-b" } } };
const handedOver = [
  message(60, { room: -15, kind: "fixed-line", line: joinedLine, text: "person-b added person-a" }),
  message(61, { room: -15, kind: "fixed-line", line: { code: "person-left", fields: { person: { senderId: 11, name: "person-a" } } }, text: "person-a left" }),
  message(62, { room: -15, kind: "fixed-line", line: { code: "no-such-line", fields: {} }, text: "something happened" }),
  message(63, { room: -15, kind: "fixed-line", line: joinedLine, text: "person-b added person-a" }),
  message(64, { room: -15, replyToMessageId: 60, text: "welcome" })
];
// A room two supervisors answer under numbers of their own: one the agency gives a label, one it gives none.
const labelled = [
  message(30, { room: -13, senderId: 44, senderName: "u44", agentName: "agent-a" }),
  message(31, { room: -13, senderId: 45, senderName: "u45", agentName: "agent-b" })
];
// A room whose message carries reactions: one by a person whose words stand on the page, one by a person with none
// there whom the receiver names, one by a person it names nobody for, and one by an agent.
const reacted = [
  message(70, {
    room: -16,
    reactions: [
      { emoji: "\u{1F44D}", by: "11" },
      { emoji: "\u{1F44D}", by: "56" },
      { emoji: "\u{2764}", by: "57" },
      { emoji: "\u{2764}", by: "agent-a" }
    ]
  })
];
// Files put in together and kept as one message carrying two pictures, beside a message of one picture.
const severalPictures = [
  message(40, { room: -29, text: "", imagePath: "/kept/40.jpg", pictures: ["/kept/40.jpg", "/kept/40-1.jpg"] }),
  message(41, { room: -29, text: "", imagePath: "/kept/41.jpg", pictures: ["/kept/41.jpg"] })
];
// Messages kept ahead of their files, none of which the receiver lists: a sound still being gathered, one nothing
// says a state of, a document whose gathering failed and whose metadata names no file of its own, and a picture and a
// voice note, which no file line stands for.
const unreceived = [
  { text: "[File a.wav]", fileState: "gathering", attachment: { file_name: "a.wav", file_size: 26_900_000, mime_type: "audio/vnd.wave" } },
  { text: "[File b.wav]", fileState: null, attachment: { file_name: "b.wav", file_size: 26_900_000, mime_type: "audio/vnd.wave" } },
  { text: "[File c [1].pdf] see this", fileState: "failed", attachment: { mime_type: "application/pdf" } },
  { text: "[Photo]", fileState: "gathering", attachment: { file_name: "p.png", mime_type: "image/png" } },
  { text: "[Voice 0:05] hello", fileState: "gathering", attachment: { mime_type: "audio/ogg" } },
  { text: "[File attachment]", fileState: null, attachment: undefined },
  { text: "[Sticker]", fileState: null, attachment: undefined }
];
// The names the receiver says people last went by, by their numbers.
const lastNames: Record<string, string> = { "5": "Person A", "11": "person-a", "56": "person-c", "64": "person-d" };
const sharedVenue = { latitude: 37.5665, longitude: 126.978, live: false, title: "A venue", address: "1 Example Street" };
// A live talk's lines as the record keeps them, the handed one among them, beside a line typed into the room.
const liveLines = [
  message(98, { room: -34, kind: "live" }),
  message(99, { room: -34, kind: "live-handed" }),
  message(100, { room: -34 })
];
const sharedPlaces = [
  message(95, { room: -33, text: "[Venue] A venue", place: sharedVenue }),
  message(96, { room: -33, text: "words alone", place: null }),
  message(97, { room: -33, text: "words from a receiver that states no place" })
];
const keptFile = (place: number, kind: string, name: string, type: string | null, size: number | null, kept = true) => ({ place, kind, name, type, size, kept });

function room(id: number, over: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, title: null, messageCount: 1, lastMessageAt: 1, pinned: false, senders: [], supervisors: [], privateOf: null, registered: true, workRoom: 0, added: false, listened: false, ...over };
}

// The receiver's room list, one room for each mark of a room added, one a chat service merely numbered and one the
// owner's words stand in never added, which a test adds and removes as the receiver's own routes would.
const numbered = room(-20, { title: "Numbered", lastMessageAt: 150_000 });
// The owner's words stand under his sender, 5.
const spoken = room(-21, { title: "Spoken", lastMessageAt: 50_000, senders: [9, 5] });
const rooms: Record<string, unknown>[] = [
  room(5, { messageCount: 3, lastMessageAt: 100_000, pinned: true }),
  numbered,
  room(-7, { title: "Room A", messageCount: 4, lastMessageAt: 200_000, supervisors: ["agent-b"] }),
  // The owner's private room, a room the console made on the record road and kept private to his account, naming no
  // supervisor: no room is the owner's by a mark of its own.
  room(-11, { messageCount: 1, lastMessageAt: 300_000, listened: true, privateOf: 3 }),
  spoken,
  room(-22, { title: "Listened", lastMessageAt: 40_000, listened: true }),
  room(-23, { title: "Added", lastMessageAt: 30_000, added: true })
];

// The supervisor the receiver's default answerer setting names, as a test sets it; none by default.
let answering = "";

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0]!;

  if (path === "/default-answerer" && answering !== "") return answer({ supervisor: answering });

  if (path === "/rooms/-7/messages/4/files") {
    return answer({ items: [keptFile(0, "audio", "bmo:voice", "audio/ogg", 1200), keptFile(1, "document", "notes.pdf", "application/pdf", null, false), keptFile(2, "photo", "p.jpg", "image/jpeg", 50)], more: false });
  }
  if (path === "/rooms/-7/messages/4/metadata") return answer({ metadata: null });
  if (path === "/rooms/-7/answerers") return answer({ default: "agent-a", voice: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false });
  if (path === "/rooms/-7/own-number") return answer({ number: 22 });
  if (path === "/rooms/-8/messages") return answer({ items: drawn, more: false });
  if (path === "/rooms/-8/messages/6/files") {
    return answer({ items: [keptFile(0, "sticker", "emoji-123.webp", "image/webp", 40), keptFile(1, "sticker", "sticker.webp", "image/webp", 90), keptFile(2, "video", "clip.mp4", "video/mp4", 5000)], more: false });
  }
  if (path === "/rooms/-8/messages/6/metadata") {
    return answer({
      metadata: {
        text: `hi ${EMOJI} there`,
        entities: [{ type: "custom_emoji", offset: 3, length: 2, custom_emoji_id: "123" }, { type: "bold", offset: 0, length: 2 }],
        buttons: [
          { text: "a web page", url: "https://example.org/page" },
          { text: "a file", url: "ftp://files.example.org/a" },
          { text: "", url: "https://example.org/unlabelled" }
        ],
        sticker: { set: "set-a" },
        attachment: { width: 640, height: 360 }
      }
    });
  }
  if (path === "/rooms/-8/messages/8/files") return answer({ items: [keptFile(0, "sticker", "item-1.emot_001.gif", null, 70)], more: false });
  if (path === "/rooms/-8/messages/8/metadata") return answer({ metadata: null });
  if (path === "/rooms/-8/messages/9/metadata") return answer({ metadata: null });
  if (path === "/rooms/-8/messages/10/files") return answer({ items: [keptFile(0, "sticker", "emoji-77.emot_002.png", "image/png", 30)], more: false });
  if (path === "/rooms/-8/messages/10/metadata") {
    return answer({
      metadata: {
        text: "(deco)(deco)",
        emoticons: [
          { offset: 6, length: 6, file: "emoji-77.emot_002.png", name: "deco" },
          { offset: 0, length: 6, file: "emoji-77.emot_002.png", name: "deco" },
          { offset: 3, length: 6, file: "emoji-77.emot_002.png", name: "deco" },
          { offset: 0, length: 6, file: "emoji-99.png", name: "other" }
        ]
      }
    });
  }
  if (path === "/rooms/-8/messages/7/files") return answer({ code: "upstream-failed", error: "the store did not answer" }, 503);
  if (path === "/rooms/-8/answerers") return answer({ default: "", voice: "", items: [], more: false });
  // A room answered in the owner's own account: the voice agent's number there is the owner's.
  if (path === "/rooms/-9/answerers") return answer({ default: "agent-a", voice: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false });
  if (path === "/rooms/-9/own-number") return answer({ number: 33 });
  if (path === "/rooms/-9/messages") return answer({ items: voiced, more: false });
  if (path === "/rooms/-12/messages") return answer({ items: numberedHigh.map((id) => message(0, { id: rawNumber(id), room: -12, text: "" })), more: false });
  if (path === "/rooms/-13/answerers") return answer({ default: "", voice: "", items: [], more: false });
  if (path === "/rooms/-13/messages") return answer({ items: labelled, more: false });
  if (path === "/rooms/-14/messages") return answer({ items: membership, more: false });
  if (path === "/rooms/-17/messages") return answer({ items: held, more: false });
  if (path === "/rooms/-15/messages") return answer({ items: handedOver, more: false });
  if (path === "/rooms/-16/messages") return answer({ items: reacted, more: false });
  if (path === "/rooms/-30/messages") return answer({ items: named, more: false });
  if (path === "/rooms/-30/members") return answer({ members: memberRoom });
  if (path === "/rooms/-31/messages") return answer({ items: unlisted, more: false });
  if (path === "/rooms/-31/members") return answer({ code: "members-unlisted", error: "the chat service lists no members" }, 409);
  if (path === "/rooms/-26/messages") return answer({ items: quotedPage, more: false });
  if (path === "/rooms/-27/answerers" || path === "/rooms/-28/answerers") return answer({ default: "agent-a", voice: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false });
  if (path === "/rooms/-27/own-number" || path === "/rooms/-28/own-number") return answer({ number: OWN_NUMBER });
  if (path === "/rooms/-27/messages") return answer({ items: throughOwn, more: false });
  if (path === "/rooms/-28/messages") {
    const after = new URL(one.path, "http://receiver").searchParams.get("after");

    return answer(after === null ? { items: consoleOnly, more: false } : { items: consoleOnly.filter((kept) => kept.id > Number(after)), more: false });
  }
  if (path === "/rooms/-32/messages") {
    return answer({ items: unreceived.map(({ text, fileState }, at) => message(at + 1, { room: -32, text, fileState })), more: false });
  }
  const awaited = /^\/rooms\/-32\/messages\/(\d+)\/metadata$/.exec(path);
  if (awaited !== null) return answer({ metadata: { attachment: unreceived[Number(awaited[1]) - 1]!.attachment } });
  if (path === "/rooms/-29/messages") return answer({ items: severalPictures, more: false });
  if (path === "/rooms/-33/messages") return answer({ items: sharedPlaces, more: false });
  if (path === "/rooms/-34/messages") return answer({ items: liveLines, more: false });
  if (path === "/rooms/-28/messages/90/sender-is-owner") return answer({ owner: false });
  if (path === "/rooms/-28/messages/90") return answer(consoleOnly[0]);
  if (path === "/rooms/-28/messages/91") return answer(consoleOnly[1]);

  if (path === "/rooms") return answer({ items: rooms, more: false });
  // A person's own BMO's private room, one line its agent said in it.
  if (path === "/rooms/-24/answerers") return answer({ default: "", voice: "", items: [{ agentName: "u7", defaultAnswerer: false }], more: false });
  if (path === "/rooms/-24/messages") return answer({ items: [message(31, { room: -24, senderId: null, senderName: "Person B Dear", agentName: "u7", text: "an answer" })], more: false });
  // One room's own read, as the list holds it.
  const listedRoom = rooms.find((one) => path === `/rooms/${String(one.id)}`);
  if (listedRoom !== undefined) return answer(listedRoom);

  if (path === "/people") {
    const ids = new URL(one.path, "http://receiver").searchParams.get("ids")!.split(",");

    return answer({ items: ids.map((id) => ({ id: Number(id), name: lastNames[id] ?? null })), more: false });
  }
  if (path === "/rooms/5/title" || path === "/rooms/-11/title") return answer({ title: null });
  if (path === "/rooms/-7/title") return answer({ title: "Room A" });
  if (path === "/rooms/-7/messages") {
    const after = new URL(one.path, "http://receiver").searchParams.get("after");

    return answer(after === null ? { items: page, more: true } : { items: [message(5), thought], more: false });
  }
  if (path === "/rooms/-7/messages/1") return answer(page[0]);
  if (path === "/rooms/-7/messages/2") return answer(page[1]);
  if (path === "/rooms/-7/day-start") return answer({ messageId: 2 });
  if (path === "/rooms/-7/message-hits") return answer({ items: [2, ...numberedHigh.map(rawNumber)] });

  return answer({ code: "no-route", error: "no route" }, 404);
});

// The agency holding the two runs of the room's one round: its own round, which called a tool, and a question its draft
// process asked, each with what it spent.
const usage = (inputTokens: number) => ({ inputTokens, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 });
const agency = standIn("AGENCY", (one) => {
  const url = new URL(one.path, "http://agency");

  if (url.pathname === "/runs" && url.searchParams.get("names") === "round:-7:1:1") {
    return answer({
      items: [
        { id: 41, agentName: "agent-a", unitName: "chat:-7:1", state: "closed", usage: usage(10) },
        { id: 42, agentName: "agent-a", unitName: "chat:-7:2", state: "closed", usage: usage(5) }
      ],
      more: false
    });
  }
  if (url.pathname === "/runs" && url.searchParams.get("names") === "round:-7:2:1") {
    return answer({
      items: [
        { id: 51, agentName: "agent-a", unitName: "chat:-7:3", state: "closed", usage: usage(10) },
        { id: 52, agentName: "agent-a", unitName: "chat:-7:4", state: "open" }
      ],
      more: false
    });
  }
  if (url.pathname === "/runs") return answer({ items: [], more: false });
  if (url.pathname === "/log-lines" && url.searchParams.get("runId") === "41") {
    return answer({ items: [{ id: 1, runId: 41, kind: "tool", text: "read a file", fields: { name: "read" }, at: 1 }], more: false });
  }
  if (url.pathname === "/log-lines") return answer({ items: [], more: false });
  // What each supervisor is called: one with a label, one the agency gives none, and two people's own BMOs, each
  // labelled with its person's name.
  if (url.pathname === "/supervisors") {
    return answer({
      items: [
        { name: "agent-a", label: "Agent A" },
        { name: "agent-b", label: null },
        { name: "u7", label: "Person B Dear", ownerAccount: 7 },
        { name: "u8", label: "Person C BMO", ownerAccount: 8 },
        { name: "u10", label: "Person D BMO", ownerAccount: 10 }
      ],
      more: false
    });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

// The account service, rendering the lines its pack holds a sentence for as their code, and refusing any other as
// its pack would.
const accounts = standIn("WEB_SERVER", (one) => {
  const code = one.body?.code;

  // Of the senders asked, the two numbers of the person quoted below are linked to one account, and so is the owner's
  // number in the room read through his account; every other sender of these pages stands unlinked and keeps the name the archive filed their line with, so no other reading changes.
  const askedSenders = one.body?.senders;

  if (one.path === "/senders/users" && Array.isArray(askedSenders)) {
    const links = askedSenders.flatMap((sender) => {
      if (sender === QUOTED_ONE || sender === QUOTED_TWO) return [{ sender, user: "8", signsIn: true }];

      return sender === OWN_NUMBER ? [{ sender, user: "9", signsIn: true }] : [];
    });

    return answer({ links });
  }

  if (one.path === "/words/render" && (code === "people-joined" || code === "person-left")) return answer({ text: `said ${code}` });
  // The BMO profiles standing for two people: one named by their company, one the deployment's own.
  if (one.path === "/users/7/agent") return answer(profileNamed({ from: "company", name: "Dear" }));
  if (one.path === "/users/8/agent") return answer(profileNamed({ from: "deployment" }));
  if (one.path === "/users/10/agent") return answer(profileNamed({ from: "company", name: "Kind" }));

  return answer({ code: "unknown-code", error: "the pack holds no line" }, 404);
});

function profileNamed(name: Record<string, unknown>): Record<string, unknown> {
  const deployment = { from: "deployment" };

  return { personalize: false, name, callNames: { ...deployment, callNames: [] }, persona: deployment, picture: deployment, own: { callNames: [], picture: false } };
}

const { listRooms, readDayStart, readMessageHits, readMessagePage, readMessagesAfter, readOneMessage, readWholeJudgements, roundFigures, roomTitleOf } = await import("../../../apps/web/server/utils/archive");
const { registerChatAgent } = await import("../../../apps/web/shared/agent-names");
const { figuresOf } = await import("../../../apps/web/server/utils/runfigures");

registerChatAgent({ name: "agent-a", label: "Agent A" });

describe("the rooms", () => {
  test("stand in the receiver's order, a private room naming no supervisor by the agent answering every such room, each pinned or not", async () => {
    expect(await listRooms()).toEqual([
      { chatId: 5, title: "Person A", agent: null, messageCount: 3, lastMessageAt: 100, pinned: true },
      { chatId: -7, title: "Room A", agent: null, messageCount: 4, lastMessageAt: 200, pinned: false },
      { chatId: -11, title: "Agent A", agent: "agent-a", messageCount: 1, lastMessageAt: 300, pinned: false },
      { chatId: -22, title: "Listened", agent: null, messageCount: 1, lastMessageAt: 40, pinned: false },
      { chatId: -23, title: "Added", agent: null, messageCount: 1, lastMessageAt: 30, pinned: false }
    ]);
    expect(await roomTitleOf(-7)).toBe("Room A");
  });

  test("stand only once added: the owner's listened private room always, a room his words stand in not until it is added", async () => {
    const listed = async () => (await listRooms()).map((one) => one.chatId);

    expect(await listed()).toContain(-11);
    expect(await listed()).not.toContain(-21);

    spoken.added = true;
    expect(await listed()).toEqual([5, -7, -11, -21, -22, -23]);

    spoken.added = false;
  });

  test("a room a chat service merely numbered comes in once the add flow adds it, and leaves once removed", async () => {
    const listed = async () => (await listRooms()).map((one) => one.chatId);

    expect(await listed()).not.toContain(-20);

    numbered.added = true;
    expect(await listed()).toEqual([5, -20, -7, -11, -22, -23]);

    rooms.splice(rooms.indexOf(numbered), 1);
    expect(await listed()).toEqual([5, -7, -11, -22, -23]);

    rooms.splice(1, 0, numbered);
    numbered.added = false;
  });

  test("a removed room stays off the list when a new message numbers it again, until the add flow adds it", async () => {
    const listed = async () => (await listRooms()).map((one) => one.chatId);
    const again = room(-27, { title: "Again", messageCount: 2, lastMessageAt: 160_000 });

    rooms.push(again);

    try {
      expect(await listed()).not.toContain(-27);

      again.added = true;
      expect(await listed()).toContain(-27);
    } finally {
      rooms.splice(rooms.indexOf(again), 1);
    }
  });

  test("say of a room a unit holds that one does, and nothing of the others", async () => {
    const kept = room(-24, { title: "Kept", added: true, holder: "unit-a" });
    const free = room(-25, { title: "Free", added: true, holder: null });

    rooms.push(kept, free);

    try {
      const listed = await listRooms();

      expect(listed.find((one) => one.chatId === -24)?.heldByUnit).toBe(true);
      expect(listed.find((one) => one.chatId === -25)).not.toHaveProperty("heldByUnit");
    } finally {
      rooms.splice(rooms.indexOf(kept), 2);
    }
  });

  test("a room the receiver marks unlisted stays off the list, and is named still where a view asks for it", async () => {
    const framed = room(-26, { title: "Framed", lastMessageAt: 5_000, supervisors: ["agent-b"], listed: false });

    rooms.push(framed);

    try {
      expect((await listRooms()).map((one) => one.chatId)).not.toContain(-26);
      expect((await listRooms({ unlisted: true })).find((one) => one.chatId === -26)?.title).toBe("Framed");
    } finally {
      rooms.splice(rooms.indexOf(framed), 1);
    }
  });

  test("a private room naming no supervisor is called by the agent answering every such room, and a one-to-one by the person it is with", async () => {
    expect(await roomTitleOf(-11)).toBe("Agent A");
    expect(await roomTitleOf(5)).toBe("Person A");
  });

  test("an agent's private room stands as its agent: the name its profile stands with, never its person's", async () => {
    const own = [
      room(-24, { title: "Person B", lastMessageAt: 20_000, supervisors: ["u7"], privateOf: 7 }),
      room(-25, { title: "Person C", lastMessageAt: 10_000, supervisors: ["u8"], privateOf: 8 })
    ];

    rooms.push(...own);

    try {
      const listed = (await listRooms()).map(({ chatId, title, agent }) => ({ chatId, title, agent }));

      expect(listed.filter((one) => one.agent !== null)).toEqual([
        { chatId: -11, title: "Agent A", agent: "agent-a" },
        { chatId: -24, title: "Dear", agent: "u7" },
        { chatId: -25, title: wording("account.label.bmo_name"), agent: "u8" }
      ]);
      expect(await roomTitleOf(-24)).toBe("Dear");

      const line = await readMessagePage(-24, null, 50);

      expect(line.messages.map((one) => one.speakerLabel)).toEqual(["Dear"]);
    } finally {
      rooms.splice(rooms.length - own.length, own.length);
    }
  });
});

describe("a private room naming no supervisor", () => {
  test("stands as the default answerer, under the name its account's BMO profile stands with where that account holds it", async () => {
    const own = room(-30, { title: "Person D", lastMessageAt: 5_000, listened: true, privateOf: 10 });

    rooms.push(own);
    answering = "u10";

    try {
      expect((await listRooms()).find((one) => one.chatId === -30)).toMatchObject({ title: "Kind", agent: "u10" });
      expect(await roomTitleOf(-30)).toBe("Kind");
    } finally {
      answering = "";
      rooms.splice(rooms.indexOf(own), 1);
    }
  });
});

describe("a page of a room", () => {
  test("is asked by its cursor, and each line is an agent's by the mark the receiver kept on it, never by its number", async () => {
    receiver.asked.length = 0;

    const read = await readMessagePage(-7, "9", 50);

    expect(receiver.asked.filter((one) => one.path.startsWith("/rooms/-7/messages?")).map((one) => one.path)).toEqual(["/rooms/-7/messages?limit=50&before=9"]);
    // Whose a line is was settled as it was kept, so nothing about the room's numbers is asked.
    expect(receiver.asked.filter((one) => /answerers|own-number|sender-is-owner/.test(one.path))).toEqual([]);
    expect(read.hasMore).toBe(true);
    expect(read.judgements).toEqual([]);
    expect(read.messages.map((one) => [one.messageId, one.agent, one.notice])).toEqual([
      ["1", false, false],
      ["2", true, false],
      ["3", true, true],
      ["4", false, false]
    ]);
    expect(read.messages[2]!.text).toBe("restarting");
    expect(read.messages[1]).toMatchObject({ answerSeconds: 4, round: "round:-7:1:1", spend: null, actions: null });
    // What the round spent and did is read apart from the page, so the page asks the agency for nothing but its agents'
    // labels.
    expect(agency.asked.filter((one) => one.path !== "/supervisors")).toEqual([]);
    expect(read.messages.map((one) => one.voicedBy ?? null)).toEqual([null, "agent-a", "agent-a", null]);
    // Where a forwarded message came from, on the row the record marks and no other.
    expect(read.messages.map((one) => one.forwardedFrom ?? null)).toEqual([{ room: -5, messageId: "3", senderName: "person-b" }, null, null, null]);
  });

  test("hands each agent's row the label the agency holds for it, and none where the agency gives none", async () => {
    const read = await readMessagePage(-13, null, 50);

    expect(read.messages.map((one) => [one.messageId, one.voicedBy, one.speakerLabel])).toEqual([
      ["30", "agent-a", "Agent A"],
      ["31", "agent-b", undefined]
    ]);
  });

  test("names the agent of an answer sent in the owner's own account from the send itself, and the owner's own line under that number his", async () => {
    receiver.asked.length = 0;

    const read = await readMessagePage(-9, null, 50);

    // Every send the receiver names its agent on is that agent's words, whichever voice it went out in: another supervisor's
    // own bot account names it as a person's account does (docs/web.md, the naming rule). A line it names no agent on is
    // the person's, whatever number it stands under.
    expect(read.messages.map((one) => [one.messageId, one.agent, one.voicedBy, one.senderName])).toEqual([
      ["20", true, "agent-a", "person-owner"],
      ["21", true, "agent-a", "person-owner"],
      ["22", false, undefined, "person-owner"]
    ]);
    expect(receiver.asked.filter((one) => one.path.includes("sender-is-owner"))).toEqual([]);
  });

  test("in a room read through a person's own account, keeps that person's lines theirs and the agent's answer the agent's, one by one", async () => {
    receiver.asked.length = 0;

    const read = await readMessagePage(-27, null, 50);

    // The number is the same on all three of the owner's and the agent's lines; the receiver's verdict on each line
    // decides (docs/web.md, 「Whose a line is」).
    expect(read.messages.map((one) => [one.messageId, one.agent, one.voicedBy, one.speakerLabel, one.senderName, one.personKey])).toEqual([
      ["80", false, undefined, undefined, "person-owner", "a9"],
      ["81", false, undefined, undefined, "person-owner", "a9"],
      ["82", false, undefined, undefined, "person-friend", undefined],
      ["83", true, "agent-a", "Agent A", "sent-as", undefined]
    ]);
    expect(receiver.asked.filter((one) => one.path.includes("sender-is-owner"))).toEqual([]);
  });

  test("reads a line the same on a whole page, past a message and as a page of one, whatever else the page holds", async () => {
    // The owner's console line and the agent's answer under one number, in a room the receiver does not hold the number
    // as the owner's: the line just sent is read alone first, as the screen asks for what came past what it holds, and
    // with the rest of the room later. Each read must draw it as the same person's line (docs/web.md, 「Whose a line
    // is」).
    receiver.asked.length = 0;

    const shape = (one: { messageId: string; agent?: boolean; voicedBy?: string; speakerLabel?: string; senderName: string; personKey?: string }) => [
      one.messageId,
      one.agent,
      one.voicedBy,
      one.speakerLabel,
      one.senderName,
      one.personKey
    ];
    const whole = (await readMessagePage(-28, null, 50)).messages.map(shape);
    const past = [...(await readMessagesAfter(-28, "89", 20)).messages, ...(await readMessagesAfter(-28, "90", 20)).messages].map(shape);
    const alone = [...(await readOneMessage(-28, "90")).messages, ...(await readOneMessage(-28, "91")).messages].map(shape);

    expect(whole).toEqual([
      ["90", false, undefined, undefined, "person-owner", "a9"],
      ["91", true, "agent-a", "Agent A", "sent-as", undefined]
    ]);
    expect(past.filter((row) => row[0] === "90")).toEqual([whole[0]!]);
    expect(past.filter((row) => row[0] === "91")).toEqual([whole[1]!, whole[1]!]);
    expect(alone).toEqual(whole);
    expect(receiver.asked.filter((one) => one.path.includes("sender-is-owner"))).toEqual([]);
  });

  test("names every line of one account's person, and the line a reply quotes, by the one name that person went by", async () => {
    const [first, second] = (await readMessagePage(-26, null, 100)).messages;

    // Both rows wear the name the person last went by on the page, whichever of their numbers said them, and the
    // answer quoting the other number's line names the same person by it (docs/web.md, 「Profile photos」).
    expect([first?.senderName, second?.senderName]).toEqual(["Carol Kim", "Carol Kim"]);
    expect(second?.replyQuote).toEqual({ messageId: "1", scope: "message", senderName: "Carol Kim", text: "words 1", pictured: false, attachment: null });
    expect([first?.personKey, second?.personKey]).toEqual(["a8", "a8"]);
    // A sender no account holds keeps the name the archive filed their line with, and carries no key of its own.
    const unlinked = (await readMessagePage(-7, null, 100)).messages[3]!;

    expect(unlinked.replyQuote?.senderName).toBe("person-a");
    expect(unlinked.personKey).toBeUndefined();
  });

  test("stands a reply that chose a passage as a quote of that passage alone, and one that chose none as the whole message", async () => {
    const [, whole, passage, none] = (await readMessagePage(-26, null, 100)).messages;

    expect(passage?.replyQuote).toEqual({ messageId: "1", scope: "passage", senderName: "Carol Kim", text: "ords", sourceText: "words 1", pictured: false, attachment: null });
    expect(whole?.replyQuote?.scope).toBe("message");
    expect(none?.replyQuote).toEqual(whole?.replyQuote);
    expect(whole?.replyQuote?.text).toBe("words 1");
  });

  test("names each line's sender by the name the room calls them, the person's own name only where the room has none", async () => {
    const read = (await readMessagePage(-30, null, 100)).messages;

    // The account's person stands under the room's name whichever of their numbers said the line, and so does the line
    // quoting it; a number no account holds takes the room's name for it, and one the room does not list keeps its own.
    expect(read.map((one) => one.senderName)).toEqual(["Hana", "Hana", "Jihwan", "self-chosen-b", "agent-a"]);
    expect(read[1]?.replyQuote?.senderName).toBe("Hana");
    expect(read[2]?.replyQuote?.senderName).toBe("Hana");
    expect(read[1]?.reactions?.map((one) => one.name)).toEqual(["Jihwan", "person-d"]);
    expect(read[4]?.agent).toBe(true);
  });

  test("keeps every name as the line arrived with it where the room's chat service lists no members", async () => {
    const read = (await readMessagePage(-31, null, 100)).messages;

    expect(read.map((one) => one.senderName)).toEqual(["self-chosen"]);
  });

  test("carries each file a message kept, by its place, with its size and type and whether it can be received, and what a reply answers", async () => {
    receiver.asked.length = 0;

    const reply = (await readMessagePage(-7, null, 100)).messages[3]!;

    expect(reply.attachments).toEqual([
      { id: 0, kind: "audio", name: wording("room.label.voice_message"), bytes: 1200, type: "audio/ogg", available: true },
      { id: 1, kind: "document", name: "notes.pdf", bytes: null, type: null, available: false, impliedType: "application/pdf" }
    ]);
    expect(reply.expressions).toEqual([]);
    expect(reply.formats).toEqual([]);
    expect(reply.replyQuote).toEqual({ messageId: "1", scope: "message", senderName: "person-a", text: "words 1", pictured: false, attachment: null });
    // The metadata of the person's words is asked even of a message that carries no file; an agent's answer that
    // carries none stands as its markdown and is asked nothing; the files are listed only where the page names one.
    expect(receiver.asked.filter((one) => /\/(files|metadata)$/.test(one.path)).map((one) => one.path).sort()).toEqual([
      "/rooms/-7/messages/1/metadata",
      "/rooms/-7/messages/4/files",
      "/rooms/-7/messages/4/metadata"
    ]);
  });

  test("stands a file the metadata names while the receiver lists none, awaited only while it is being gathered", async () => {
    const sound = { id: 0, kind: "audio" as const, bytes: 26_900_000, type: null, available: false };
    const marked = { id: 0, kind: "document" as const, bytes: null, type: null, available: false };

    expect((await readMessagePage(-32, null, 100)).messages.map((one) => one.attachments)).toEqual([
      [{ ...sound, name: "a.wav", awaiting: true }],
      [{ ...sound, name: "b.wav", awaiting: false }],
      [{ id: 0, kind: "document", name: "c [1].pdf", bytes: null, type: null, available: false, awaiting: false }],
      [{ ...marked, name: "p.png", awaiting: true }],
      [{ ...marked, kind: "audio", name: wording("room.label.voice_message"), awaiting: true }],
      [{ ...marked, name: "attachment", awaiting: false }],
      [{ ...marked, name: wording("room.label.quote_sticker"), awaiting: false }]
    ]);
  });

  test("counts the pictures of a message that carries more than one, and none on a message of one", async () => {
    const [two, one] = (await readMessagePage(-29, null, 100)).messages;

    expect(two!.pictureCount).toBe(2);
    expect(one!.imagePath).not.toBeNull();
    expect(one!.pictureCount).toBeUndefined();
  });

  test("draws a custom emoji over the words it stands for, the latest sticker alone, and a video in the shape it arrived in", async () => {
    const [shown, unlisted, other, pictured] = (await readMessagePage(-8, null, 100)).messages;
    const emoji = { id: 0, kind: "sticker" as const, name: "emoji-123.webp", bytes: 40, type: "image/webp", available: true };

    expect(shown!.expressions).toEqual([{ offset: 3, length: 2, attachment: emoji }]);
    expect(shown!.attachments).toEqual([
      { id: 1, kind: "sticker", name: "sticker.webp", bytes: 90, type: "image/webp", available: true },
      { id: 2, kind: "video", name: "clip.mp4", bytes: 5000, type: "video/mp4", available: true, shape: { width: 640, height: 360 } }
    ]);
    // A list the receiver could not give leaves the files named and unavailable, and the page stands.
    expect(unlisted!.attachments).toEqual([{ id: 0, kind: "document", name: "lost.pdf", bytes: null, type: null, available: false }]);
    // A sticker file stands whatever chat service kept it and whatever it is named, a GIF among them, and a message the
    // record keeps under the sticker kind says so.
    expect(other!.attachments).toEqual([{ id: 0, kind: "sticker", name: "item-1.emot_001.gif", bytes: 70, type: "image/gif", available: true }]);
    expect([shown!.sticker, other!.sticker, pictured!.sticker]).toEqual([undefined, true, true]);
  });

  test("draws an inline emoticon over each occurrence of its name, with no sticker of the message", async () => {
    const [, , , , inline] = (await readMessagePage(-8, null, 100)).messages;
    const emoticon = { id: 0, kind: "sticker" as const, name: "emoji-77.emot_002.png", bytes: 30, type: "image/png", available: true };

    expect(inline!.expressions).toEqual([{ offset: 0, length: 6, attachment: emoticon }, { offset: 6, length: 6, attachment: emoticon }]);
    expect(inline!.attachments).toEqual([]);
    expect(inline!.sticker).toBeUndefined();
  });

  test("carries a message's web-address buttons on its row and none where its metadata names no such button", async () => {
    const [shown, unlisted, , , inline] = (await readMessagePage(-8, null, 100)).messages;

    expect(shown!.buttons).toEqual([{ text: "a web page", url: "https://example.org/page" }]);
    expect(unlisted!.buttons).toBeUndefined();
    expect(inline!.buttons).toBeUndefined();
  });

  test("a thinking message is told by the kind the record names, and carries no voice briefing chip", async () => {
    const read = (await readMessagesAfter(-7, "4", 20)).messages;

    expect(read.map((one) => [one.messageId, one.agent, one.thinking === true])).toEqual([
      ["5", false, false],
      ["6", true, true]
    ]);
    expect(read[1]!.briefing ?? null).toBeNull();
  });

  test("a fixed line stands as a system line by its kind, never by its words", async () => {
    const read = (await readMessagePage(-14, null, 50)).messages;

    expect(read.map((one) => [one.messageId, one.notice])).toEqual([
      ["50", true],
      ["51", false],
      ...NOTICE_MARKS.map((_, at) => [String(52 + at), true])
    ]);
  });

  test("a row kept as the service's marked line stands as a system line, its words without the mark", async () => {
    const read = (await readMessagePage(-14, null, 50)).messages.filter((one) => Number(one.messageId) >= 52);

    expect(NOTICE_MARKS.length).toBe(4);
    expect(read.map((one) => [one.notice, one.agent, one.text])).toEqual(NOTICE_MARKS.map(() => [true, false, "restarting"]));
  });

  test("a fixed line's words, and a reply's quote of it, are the server's rendering of its line, and the kept words where it renders none", async () => {
    const read = (await readMessagePage(-15, null, 50)).messages;

    expect(read.map((one) => [one.messageId, one.notice, one.text])).toEqual([
      ["60", true, "said people-joined"],
      ["61", true, "said person-left"],
      ["62", true, "something happened"],
      ["63", true, "said people-joined"],
      ["64", false, "welcome"]
    ]);
    expect(read[4]!.replyQuote?.text).toBe("said people-joined");
    // Each line is asked once a page, as its code and fields in the pack's language. The page asks its lines at
    // once, so the stand-in hears them in whatever order they arrive.
    const renders = accounts.asked.filter((one) => one.path === "/words/render" && one.body?.code !== "account-let-in");
    const byCode = (one: unknown): string => String((one as { code?: unknown }).code);

    expect(renders.map((one) => one.body).toSorted((a, b) => byCode(a).localeCompare(byCode(b)))).toEqual([
      { code: "no-such-line", language: "ko" },
      { ...joinedLine.fields, code: "people-joined", language: "ko" },
      { person: { senderId: 11, name: "person-a" }, code: "person-left", language: "ko" }
    ]);
  });

  test("names each reactor of the page as the receiver says they last went by, asking once for every person", async () => {
    const read = (await readMessagePage(-16, null, 50)).messages;

    expect(read[0]!.reactions).toEqual([
      { emoji: "\u{1F44D}", by: "11", name: "person-a" },
      { emoji: "\u{1F44D}", by: "56", name: "person-c" },
      { emoji: "\u{2764}", by: "57", name: null },
      { emoji: "\u{2764}", by: "agent-a", name: null }
    ]);
    expect(receiver.asked.filter((one) => one.path.startsWith("/people?")).at(-1)?.path).toBe("/people?ids=11%2C56%2C57");
  });

  test("names each chat service a message did not go to with why, without the service's own sentence, and nothing of one that went", async () => {
    expect((await readMessagePage(-17, null, 50)).messages.map((one) => one.undelivered)).toEqual([
      [{ provider: "telegram", reason: "refused", code: "read-only" }],
      [{ provider: "", reason: "no-road", code: null }],
      [
        {
          provider: "teams",
          reason: "refused",
          code: "partly",
          files: [{ name: "holiday.png", bytes: 3145728 }, { name: "notes.txt" }]
        }
      ],
      undefined,
      [{ provider: "telegram", reason: "refused", code: null, state: "held", unsure: true, resend: true }]
    ]);
  });

  test("carries how many read a message as its chat services told, a told none among them, and nothing where none told", async () => {
    expect((await readMessagePage(-17, null, 50)).messages.map((one) => one.readCount)).toEqual([2, undefined, undefined, 0, undefined]);
  });

  test("carries the place a message shares, which stands as no system line, and none where it shares none", async () => {
    const read = (await readMessagePage(-33, null, 50)).messages;

    expect(read.map((one) => [one.place, one.notice])).toEqual([[sharedVenue, false], [undefined, false], [undefined, false]]);
    expect(read[0]!.text).toBe("[Venue] A venue");
  });

  test("marks the lines of a live talk, a handed one among them, and no other", async () => {
    const read = (await readMessagePage(-34, null, 50)).messages;

    expect(read.map((one) => [one.messageId, one.live === true])).toEqual([["98", true], ["99", true], ["100", false]]);
  });

  test("a message numbered past 2^53 carries its exact id", async () => {
    const read = (await readMessagePage(-12, null, 50)).messages;

    expect(read.map((one) => one.messageId)).toEqual(numberedHigh);
  });

  test("past a message, and where a day begins", async () => {
    expect((await readMessagesAfter(-7, "4", 20)).messages.map((one) => one.messageId)).toEqual(["5", "6"]);
    expect(await readDayStart(-7, 1_790_000_000)).toEqual({ messageId: "2" });
    expect(await readWholeJudgements(-7, [1], { from: 0, to: 1 })).toEqual([]);
  });

  test("where a phrase stands in the whole room, each id exact", async () => {
    receiver.asked.length = 0;

    expect(await readMessageHits(-7, "a room?")).toEqual(["2", ...numberedHigh]);
    expect(receiver.asked.map((one) => new URL(one.path, "http://receiver").searchParams.get("q"))).toEqual(["a room?"]);
  });
});

describe("a round's figures", () => {
  test("are read for the rounds of the room's own answers, each round once with its runs side by side", async () => {
    agency.asked.length = 0;

    const read = await roundFigures(-7, ["2", "1", "99"]);

    expect(read).toHaveLength(1);
    expect(read[0]).toMatchObject({ messageId: "2", round: "round:-7:1:1", settled: true, spend: { inputTokens: 15, outputTokens: 4, measured: 2 } });
    expect(read[0]!.actions).toMatchObject({ agent: "agent-a", runs: ["chat:-7:1", "chat:-7:2"], tools: 1 });
    expect(agency.asked.filter((one) => one.path.startsWith("/runs?")).map((one) => one.path)).toEqual(["/runs?names=round%3A-7%3A1%3A1&limit=50"]);
    expect(agency.asked.filter((one) => one.path.startsWith("/log-lines?")).map((one) => new URL(one.path, "http://agency").searchParams.get("runId")).sort()).toEqual(["41", "42"]);
  });

  test("stand settled once every run of the round has closed, and not while one is still open", async () => {
    expect((await figuresOf("round:-7:1:1"))?.settled).toBe(true);
    expect((await figuresOf("round:-7:2:1"))?.settled).toBe(false);
  });
});
