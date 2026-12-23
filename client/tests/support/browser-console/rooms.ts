// The rooms, messages and pictures the receiver's stand-in answers.

import sharp from "sharp";

import { HIGH_ROOM } from "../high-room";
import { LABELS } from "../media-labels";
import { rawNumber } from "../raw-number";
import { SYSTEM_ROOM } from "../system-room";
import { UNREAD_ROOM } from "../unread-room";

// The owner's room, which the receiver's stand-in names as theirs and lists, and a room an account meets two behind.
export const OWNER_CHAT = 42;
// The sender the receiver's stand-in names as each signed-in person's own record identity.
export const OWNER_SENDER = 1;
export const UNREAD_CHAT = UNREAD_ROOM;
// A room the console made on the record road, its words standing under no chat service: the owner's under their own
// sender, the chat agent's under no number at all.
export const RECORD_CHAT = -9_000_000_000_099;
// A room whose messages carry what a messenger sends besides words: an album of three tall pictures, an animated
// sticker, an animation, reactions of several people with their pictures, two videos, and three kept files that stand
// as file lines: a document under a caption, a sound in a form no browser plays, and a document that could not be
// received; then a lone square picture under a caption of several lines from person-b, and one from the account that reads
// the room.
export const MEDIA_CHAT = 44;
// A room of stickers and emoticons from two chat services, each standing as the picture alone (docs/web.md, the room screen's
// wordless messages): a still sticker and a video sticker kept as files, a moving emoticon kept as the message's picture whose
// file plays it once, a GIF sticker kept as a file that plays once, the same emoticon sent with words, an animated
// sticker's scene, the emoticon sent with a word by the account that reads the room, so it stands on the right, and an
// APNG sticker kept as a file that plays once.
export const STICKER_CHAT = 45;
// A room of messages that are one picture and nothing else, each standing alone, and pictures that keep their bubbles
// beside them (docs/web.md, the room screen's wordless messages; LONE_PICTURES).
export const LONE_CHAT = 46;
// A room of two shared places (docs/web.md, the room screen's place card): another person's live location and a venue
// the account that reads the room shared, each with the line the archive writes for it.
export const PLACE_CHAT = 48;
// A room a chat service numbered and listed, which the owner speaks in but never added, allowed or gave an agent: the
// console leaves it out of the room list until it is added from the room add dialog, and once its registration is removed
// it is a room never added again, so a file adding and removing it runs again on the same console. Whether it is added
// is what the receiver's stand-in last did with it.
export const NUMBERED_CHAT = -9_002_000_000_001;
export const numbered: { added: boolean } = { added: false };
// A room the chat service's account is in that was never added and stands on no list, for a reader's choice of
// whether such rooms are kept; and the choices the stand-in keeps, each person's own on a chat service, by the
// service and the account, and a room's own (the receiver's docs/receiver.md, 「Keeping a room never added」).
export const QUIET_CHAT = -9_002_000_000_009;
export const serviceKeeping = new Map<string, boolean>();
export const roomKeeping = new Map<number, boolean>();
// Two rooms of more than two pages, read back to their oldest line: one a chat service numbers past 2^53, a thousand
// apart as such a service spaces its numbers, on that service, which reads a room's past back, and on a second, which
// reads nothing back; and one numbered from 1 on the second alone. Each answers a page by the place its cursor stands in the line, as the receiver does,
// so a cursor naming no line it holds reads nothing.
export const PAST_CHAT = -9_002_000_000_002;
const PAST_LINE = Array.from({ length: 75 }, (_, at) => String(3_973_000_000_000_000_177n + BigInt(at) * 1_000n));
export const PAGED_CHAT = -9_002_000_000_003;
// The largest file the second chat service declares it takes, a million bytes.
export const CHAT_B_FILE_BYTES = 1_000_000;
const PAGED_LINE = Array.from({ length: 70 }, (_, at) => String(at + 1));
// Whose private room each room is, as the receiver keeps it (its `docs/api.md`, 「Rooms」): another account's private room
// with its own BMO, which the fixture administrator reads and changes nothing of. Every other room is no one's. A write
// naming an account it is not that account's is refused 403 `private-room`, as the receiver refuses it.
export const PRIVATE_CHAT = -9_003_000_000_001;
export const PRIVATE_ACCOUNT = 9_003_001;
// A private room on the record alone with its own BMO, which no fixture account holds; an account below that stays
// null leads and reads no room.
export const OVERLAY_CHAT = -9_003_000_000_002;
export let overlayAccount: number | null = null;
// The account that leads the record room, so the room information's picture setting stands for it.
export let roomInfoAccount: number | null = null;

// An account reading the unread room, and the numbered room while that room is added.
export let sidebarAccount: number | null = null;
// A room no fixture account stands in.
const PRESENCE_CHAT = -9_004_000_000_001;
// A person's own BMO's private room, titled on the receiver by the person, its BMO labelled with the person's name and
// its profile naming it `Dear`.
export const OWN_BMO_CHAT = -9_006_000_000_001;
export const OWN_BMO = "agent-room-bmo";
export const OWN_BMO_PERSON = "agent-room-person";
export let ownBmoAccount: number | null = null;

export const presence = { frames: "" };

const FIXTURE_ROOMS: Record<string, number> = { OWNER_CHAT, UNREAD_CHAT, RECORD_CHAT, MEDIA_CHAT, STICKER_CHAT, LONE_CHAT, PLACE_CHAT, NUMBERED_CHAT, PAST_CHAT, PAGED_CHAT, PRIVATE_CHAT, OVERLAY_CHAT, PRESENCE_CHAT, HIGH_ROOM, SYSTEM_ROOM, OWN_BMO_CHAT };
const sharedRooms = Object.entries(FIXTURE_ROOMS).filter(([, id], at, all) => all.findIndex(([, other]) => other === id) !== at);

if (sharedRooms.length > 0) {
  throw new Error(`fixture rooms share a number: ${sharedRooms.map(([name, id]) => `${name} on ${id}`).join(", ")}`);
}

export function privacyOf(chat: number): { privateOf: number | null; sealed: boolean } {
  if (chat === OVERLAY_CHAT) return { privateOf: overlayAccount, sealed: false };

  return { privateOf: chat === PRIVATE_CHAT ? PRIVATE_ACCOUNT : chat === OWN_BMO_CHAT ? ownBmoAccount : null, sealed: false };
}

// The rooms each supervisor answers, in the receiver's order, each answered alone for the people of its own room:
// the rooms that name no supervisor stand under the default answerer, and every private room under the BMO of the
// account it is whose. One branch of the receiver's stand-in reads this for any supervisor asked.
export const ANSWERED_ROOMS: Record<string, { id: number; title: string | null }[]> = {
  "agent-a": [{ id: OWNER_CHAT, title: null }, { id: UNREAD_CHAT, title: "unread-room" }],
  "overlay-bmo": [{ id: OVERLAY_CHAT, title: null }],
  "private-bmo": [{ id: PRIVATE_CHAT, title: null }]
};

// The rooms a write to the receiver changes, and the account it names in its query, its body or the relay's
// `Owner-Key`; null where it changes no room.
async function writeOf(path: string, request: Request): Promise<{ rooms: number[]; account: number | null } | null> {
  if (request.method === "GET" || request.method === "HEAD") return null;

  const url = new URL(request.url);
  const body = (request.headers.get("content-type") ?? "").includes("application/json") ? ((await request.clone().json().catch(() => null)) as Record<string, unknown> | null) : null;
  const named = [url.searchParams.get("account"), body?.account, request.headers.get("owner-key")].map((one) => Number(one ?? NaN)).find(Number.isSafeInteger) ?? null;
  const room = /^\/(?:rooms|pinned-rooms|avatars\/room)\/(-?\d+)/.exec(path)?.[1] ?? (path === "/pinned-rooms" ? body?.room : null);
  const rooms = [room, path.endsWith("/forwards") ? body?.to : null].map(Number).filter(Number.isSafeInteger);

  return rooms.length === 0 ? null : { rooms, account: named };
}

// The receiver's refusal of a write in another account's private room or a sealed one, or null where it stands.
export async function privateRefusal(path: string, request: Request): Promise<Response | null> {
  const write = await writeOf(path, request);

  if (write === null || write.account === null) return null;

  for (const room of write.rooms) {
    const { privateOf, sealed } = privacyOf(room);

    if (sealed || (privateOf !== null && privateOf !== write.account)) {
      return Response.json({ code: "private-room", error: "another account's private room", room, account: write.account ?? 0 }, { status: 403 });
    }
  }

  return null;
}
// What an account said into the KakaoTalk-sized room (tests/support/high-room.ts), each with the name it is shown by
// and the message it answers, and the reaction each of the room's messages carries, kept for as long as the console
// stands. A reaction stands as the room's other person's, so a press always sets it and a run of a file again finds
// the same.
export const high: { said: { id: string; name: string; text: string; replyTo: string | null }[]; reactions: Map<string, string> } = { said: [], reactions: new Map() };
// The sender the receiver's stand-in files an account's words in that room under, a number no other fixture sender
// stands under.
export const HIGH_SPEAKER = 9;
// A tall picture, as a phone's screenshot stands: drawn as an SVG of that size.
export const TALL = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="591" height="1280"><rect width="591" height="1280" fill="#3a6"/></svg>');
// A square picture, as a profile picture or a drawing stands, larger than a bubble may be.
export const SQUARE = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#36a"/></svg>');
// The lone pictures of the media room, each square.
export const SQUARE_PICTURES = [16, 17];
// The sender linked to the account the media room's file signs in with, so the picture it sent stands on the right.
export const PICTURES_SENDER = 9;
// What bmo-explorer's link preview answers for the pages the media room's link messages lead to, by the path of the
// address on the receiver's stand-in (docs/web.md, the link previews rule): one page declaring its title, description,
// site and picture for sharing, and one declaring its title and description alone.
export const LINK_PREVIEWS: Record<string, (origin: string) => Record<string, string | null>> = {
  "/link-page": (origin) => ({
    title: "A page worth reading", description: "What the page says of itself, in a sentence or two.", siteName: "Example Site", image: `${origin}/link-page/picture.png`
  }),
  "/link-page/plain": () => ({ title: "Plain page title", description: "The page's meta description.", siteName: null, image: null })
};
// The picture the first page names, as bmo-explorer's picture entry answers it cut to a card's square: a JPEG of that
// square.
export const LINK_PICTURE = await sharp({ create: { width: 240, height: 240, channels: 3, background: "#3366aa" } }).jpeg().toBuffer();
// An animated sticker: a one-second Lottie scene of one square turning at an even pace, gzipped as Telegram keeps it.
export const STICKER = Bun.gzipSync(new TextEncoder().encode(JSON.stringify({
  v: "5.5.2", fr: 30, ip: 0, op: 30, w: 512, h: 512, layers: [{
    ty: 4, ind: 1, ip: 0, op: 30, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 30, s: [360] }] }, p: { a: 0, k: [256, 256] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] } },
    shapes: [{ ty: "rc", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [200, 200] }, r: { a: 0, k: 0 } }, { ty: "fl", c: { a: 0, k: [0.2, 0.6, 0.9, 1] }, o: { a: 0, k: 100 } }]
  }]
})));
// Two videos a person sent: a wide one and a tall one, each three seconds of a moving test picture as WebM, which the
// test browser plays, and the shape the chat service described each in, as a phone's recording states it.
export const VIDEOS: Record<number, { name: string; bytes: Uint8Array<ArrayBuffer>; shape: { width: number; height: number } }> = {
  11: { name: "clip-wide.webm", bytes: new Uint8Array(await Bun.file(new URL("../room-video-wide.webm", import.meta.url)).arrayBuffer()), shape: { width: 1280, height: 720 } },
  12: { name: "clip-tall.webm", bytes: new Uint8Array(await Bun.file(new URL("../room-video-tall.webm", import.meta.url)).arrayBuffer()), shape: { width: 720, height: 1280 } }
};
// The sticker room's sticker files, by message, and the emoticon two of its messages keep as their picture.
const fixture = async (name: string): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await Bun.file(new URL(`../${name}`, import.meta.url)).arrayBuffer());
export const STICKER_FILES: Record<number, { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }> = {
  1: { name: "sticker-still.webp", type: "image/webp", bytes: await fixture("room-sticker-still.webp") },
  2: { name: "sticker-video.webm", type: "video/webm", bytes: await fixture("room-sticker.webm") },
  4: { name: "sticker-once.gif", type: "image/gif", bytes: await fixture("room-sticker-once.gif") },
  6: { name: "sticker-scene.tgs", type: "application/x-tgsticker", bytes: STICKER },
  8: { name: "sticker-once.png", type: "image/png", bytes: await fixture("room-sticker-once.png") }
};
export const EMOTICON = await fixture("room-emoticon-once.webp");
// The sticker room's message whose sticker the chat service is still gathering: it stands under its mark, with no
// file yet, and its metadata names the emoji it was sent for.
export const GATHERING_STICKER = 9;
export const GATHERING_EMOJI = "\u{1F4AD}";
// The sender linked to the account the sticker room's file signs in with.
export const STICKERS_SENDER = 10;
// The sender of the account that works a room's record from the room menus, who has said something in the pictures
// room (tests/browser/session-acts.test.ts).
export const SESSION_SENDER = 31;
// The lone picture room's messages, by message: an emoticon a chat service handed over as a plain square picture with
// no words, a photo under its mark alone, a GIF under its mark with the shape the chat service said, a photo with no
// words from the account that reads the room, so it stands on the right, a photo with a caption, a photo with no words
// answering another message, and words from the reader; then lines a chat client handed over with its own label for what
// they carried as their whole words, as the record keeps them: a photo under the picture label, one under the count of
// pictures, one under the lower-case English label, a video under the video label and a file under its own name, and a
// photo whose words hold the picture label among more. Each picture is an SVG of its size, and the GIF and the video are
// a short WebM clip.
const svgPicture = (width: number, height: number, fill: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`);
export const LONE_PICTURES: Record<number, { text: string; picture?: Uint8Array<ArrayBuffer>; animation?: { width: number; height: number }; filed?: { kind: "video" | "document"; name: string }; senderId?: number; replyTo?: number }> = {
  9: { text: "", picture: svgPicture(360, 360, "#e94") },
  10: { text: "[Photo]", picture: svgPicture(1280, 960, "#49e") },
  11: { text: "[GIF 0:01]", animation: { width: 800, height: 600 } },
  12: { text: "", picture: svgPicture(600, 1280, "#4a6"), senderId: STICKERS_SENDER },
  13: { text: "[Photo] a caption under the photo", picture: svgPicture(1280, 960, "#a4e") },
  14: { text: "[Photo]", picture: svgPicture(1280, 960, "#e4a"), replyTo: 10 },
  15: { text: "ok", senderId: STICKERS_SENDER },
  16: { text: LABELS.picture, picture: svgPicture(960, 1280, "#6ae") },
  17: { text: LABELS.pictures, picture: svgPicture(1280, 960, "#ea6") },
  18: { text: "photo", picture: svgPicture(1280, 960, "#a6e") },
  19: { text: LABELS.video, filed: { kind: "video", name: "1-0.webm" } },
  20: { text: "20261118_071900.mp4", filed: { kind: "document", name: "20261118_071900.mp4" } },
  21: { text: `${LABELS.picture} from the trip`, picture: svgPicture(1280, 960, "#6ea") }
};
export const EMOTICON_MESSAGES = [3, 5, 7];
// The kept files that stand as file lines, by message, as the receiver lists each.
export const FILE_LINES: Record<number, { kind: string; name: string; size: number; type: string; kept: boolean }> = {
  13: { kind: "document", name: "meeting-notes-and-follow-up-actions.pdf", size: 1_258_291, type: "application/pdf", kept: true },
  14: { kind: "audio", name: "memo.amr", size: 20_480, type: "audio/amr", kept: true },
  15: { kind: "document", name: "report.zip", size: 0, type: "application/zip", kept: false }
};
// The person number the chat agent's own words stand under in the owner's room, whose picture is its face.
export const AGENT_FACE = 501;
// A picture's bytes: one grey pixel.
export const PIXEL = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
// When that room's line was said, fixed for the harness's life so a mark on it stays where it was made.
export const LINE_AT = Date.now();

// A message's formatting entities as the chat service hands them: each phrase located by its offset into the
// words in UTF-16 code units, in the order given, with whatever else the entity type carries.
export function formatEntities(words: string, placed: readonly [phrase: string, type: string, extra?: Record<string, unknown>][]): Record<string, unknown>[] {
  let from = 0;

  return placed.map(([phrase, type, extra]) => {
    const offset = words.indexOf(phrase, from);

    if (offset < 0) throw new Error(`browser-console: ${JSON.stringify(phrase)} not found in ${JSON.stringify(words)} from ${from}`);

    from = offset + phrase.length;

    return { type, offset, length: phrase.length, ...extra };
  });
}

// The two rooms read back to their oldest line, as the receiver answers them: a page of `limit` lines ending just
// before `before`, or past `after`, by the place the cursor stands in the line; the room's chat service; and the verbs
// its road there performs. Null for any other road.
export function pagedRoom(path: string, query: URLSearchParams): Response | null {
  const room = new RegExp(`^/rooms/(${PAST_CHAT}|${PAGED_CHAT})(/.*)?$`).exec(path);

  if (room === null) return null;

  const chat = Number(room[1]);
  const line = chat === PAST_CHAT ? PAST_LINE : PAGED_LINE;
  const message = (id: string) => ({
    id: rawNumber(id), room: chat, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 600_000 + line.indexOf(id) * 1_000,
    text: `line ${line.indexOf(id) + 1}`, imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: []
  });

  switch (room[2] ?? "") {
    case "/messages": {
      const limit = Number(query.get("limit") ?? "30");
      const after = query.get("after");

      if (after !== null) {
        const from = line.indexOf(after);
        const items = from === -1 ? [] : line.slice(from + 1, from + 1 + limit);

        return Response.json({ items: items.map(message), more: from !== -1 && from + 1 + limit < line.length });
      }

      const before = query.get("before");
      const end = before === null ? line.length : line.indexOf(before);
      const start = Math.max(0, end - limit);

      return Response.json(end === -1 ? { items: [], more: false } : { items: line.slice(start, end).map(message), more: start > 0 });
    }
    case "/providers":
      // The second chat service declares the largest file it takes, so both rooms take a file up to its limit.
      return Response.json({ providers: chat === PAST_CHAT ? ["chat-b", "chat-a"] : ["chat-b"], chosen: false, fileLimit: { provider: "chat-b", bytes: CHAT_B_FILE_BYTES } });
    case "/message-hits": {
      const phrase = (query.get("q") ?? "").trim().toLowerCase();

      return Response.json({ items: phrase === "" ? [] : line.filter((id) => message(id).text.includes(phrase)).map((id) => rawNumber(id)) });
    }
    case "/title":
      return Response.json({ title: chat === PAST_CHAT ? "past-room" : "paged-room" });
    default: {
      const one = /^\/messages\/(-?\d+)$/.exec(room[2] ?? "");

      if (one !== null && line.includes(one[1]!)) return Response.json(message(one[1]!));

      return null;
    }
  }
}
