// The receiver's stand-in: the routes it answers.

import { HIGH_ALBUM, HIGH_ANSWERED, HIGH_FILE, HIGH_FILE_NAME, HIGH_FILE_WORDS, HIGH_LINE, HIGH_PICTURE, HIGH_ROOM, highSent, highWords } from "../high-room";
import { rawNumber } from "../raw-number";
import { SYSTEM_ROOM, systemRoom } from "../system-room";
import { UNREAD_LINE } from "../unread-room";
import { activity, AGENTS_SUBJECT_SUPERVISORS, supervisorsGone } from "./agency-answers";
import { AGENT_FACE, ANSWERED_ROOMS, CHAT_B_FILE_BYTES, EMOTICON, EMOTICON_MESSAGES, FILE_LINES, formatEntities, GATHERING_EMOJI, GATHERING_STICKER, high, HIGH_SPEAKER, LINE_AT, LONE_CHAT, LONE_PICTURES, MEDIA_CHAT, numbered, NUMBERED_CHAT, OVERLAY_CHAT, overlayAccount, OWN_BMO, OWN_BMO_CHAT, OWN_BMO_PERSON, ownBmoAccount, OWNER_CHAT, OWNER_SENDER, PAGED_CHAT, pagedRoom, PAST_CHAT, PICTURES_SENDER, PIXEL, PLACE_CHAT, presence, privacyOf, PRIVATE_ACCOUNT, PRIVATE_CHAT, privateRefusal, QUIET_CHAT, RECORD_CHAT, roomInfoAccount, roomKeeping, serviceKeeping, SESSION_SENDER, sidebarAccount, SQUARE, SQUARE_PICTURES, STICKER, STICKER_CHAT, STICKER_FILES, STICKERS_SENDER, TALL, UNREAD_CHAT, VIDEOS } from "./rooms";
import { silentStream, state, type UnitAnswer } from "./state";

export const receiverUnit: UnitAnswer = async (path, request) => {
  const now = Date.now();
  const refused = await privateRefusal(path, request);

  if (refused !== null) return refused;
  // One room: the owner's, with nothing said in it. Its moments are the receiver's milliseconds. Every room built
  // from it stands on the listen list, so each stands in the room list as an added room.
  const room = {
    id: OWNER_CHAT, title: null, messageCount: 0, lastMessageAt: null, pinned: false, senders: [],
    supervisors: [], registered: true, workRoom: OWNER_CHAT, added: false, listened: true
  };
  // Another account's private room with its own BMO, two lines said in it, which the administrator reads alone.
  const privateRoom = {
    ...room, id: PRIVATE_CHAT, title: "private-room", ownerRoom: false, workRoom: PRIVATE_CHAT, supervisors: ["agent-c"], messageCount: 2,
    lastMessageAt: LINE_AT - 300
  };
  // The reader's own room with their BMO, on the record alone and answered by their own BMO alone, for the room
  // screen's separate conversation (tests/browser/room-overlay.test.ts).
  const overlayRoom = { ...room, id: OVERLAY_CHAT, title: "own-bmo-room", ownerRoom: false, workRoom: OVERLAY_CHAT, supervisors: ["overlay-bmo"] };
  const privateLine = [
    { id: 1, room: PRIVATE_CHAT, senderId: 8, senderName: "person-c", sentAt: LINE_AT - 600, text: "a word of my own", imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: "record", files: [] },
    { id: 2, room: PRIVATE_CHAT, senderId: null, senderName: "Agent C", agentName: "agent-c", sentAt: LINE_AT - 300, text: "an answer to it", imagePath: null, replyToMessageId: null, answerSeconds: 2, round: null, album: null, via: "record", files: [] }
  ];

  // A second room, whose line grows while it is first read: asked for its newest message it answers the first,
  // and past that one it answers two more, so a reader meeting it for the first time is two behind. Its ids run
  // past 2^53 (UNREAD_LINE) and are written as the exact digits a receiver writes.
  const behind = { ...room, id: UNREAD_CHAT, title: "unread-room", ownerRoom: false, workRoom: UNREAD_CHAT, lastMessageAt: LINE_AT - 1_000 };
  const said = (id: string, at: number) => ({
    id: rawNumber(id), room: UNREAD_CHAT, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 3_000 + at * 1_000, text: `words ${at + 1}`,
    imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: []
  });
  const line = UNREAD_LINE.map((id, at) => ({ id, message: said(id, at) }));
  const recorded = { ...room, id: RECORD_CHAT, title: "record-room", ownerRoom: false, workRoom: RECORD_CHAT, lastMessageAt: LINE_AT - 4_000 };
  const kept = (id: number, sentAt: number, over: Record<string, unknown>) => ({
    id, room: RECORD_CHAT, senderId: 1, senderName: "owner", sentAt, text: `record ${id}`, imagePath: null, replyToMessageId: null,
    answerSeconds: null, round: null, album: null, via: "record", files: [], ...over
  });
  // What the record keeps done to its messages: a pin and two reactions, the owner's own among them, an edit, and a
  // delete that cleared the words and kept the row.
  const record = [
    kept(-1, LINE_AT - 6_000, { pinnedAt: LINE_AT - 500, reactions: [{ emoji: "\u{1F44D}", by: "1" }, { emoji: "\u{1F44D}", by: "agent-a" }] }),
    kept(-2, LINE_AT - 5_000, { senderId: null, senderName: "Agent A", agentName: "agent-a", answerSeconds: 3, editedAt: LINE_AT - 4_500 }),
    kept(-3, LINE_AT - 4_000, { text: "", deletedAt: LINE_AT - 3_000 })
  ];

  // The receiver's stream stands open and says nothing but the presence it tells as it opens (the presence fixture), so
  // a tab's stream stays open and carries the console's own words between the units' silences.
  if (path === "/events") return silentStream(presence.frames);
  // The signed-in person's own private room, found as anyone's is.
  if (/^\/accounts\/\d+\/private-room$/.test(path)) return Response.json({ account: Number(path.split("/")[2]), room: OWNER_CHAT });
  // The record identity every signed-in person speaks under on the record road: the one sender the browser tests stand
  // as their own words, so their messages stand on the right.
  if (/^\/accounts\/\d+\/identity$/.test(path) && request.method === "PUT") return Response.json({ account: Number(path.split("/")[2]), sender: OWNER_SENDER });
  if (path === "/live") return Response.json({ at: now, compacting: [], queued: [], rounds: [] });
  // The pictures account's linked sender stood in this room, which is what lets that account read it (docs/web.md,
  // 「Access」).
  const media = { ...room, id: MEDIA_CHAT, title: "media-room", ownerRoom: false, workRoom: MEDIA_CHAT, lastMessageAt: LINE_AT - 500, senders: [PICTURES_SENDER] };
  const shown = (id: number, over: Record<string, unknown>) => ({
    id, room: MEDIA_CHAT, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 4_000 + id, text: "", imagePath: null,
    replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [], ...over
  });
  // A person's words carrying every formatting entity the room screen draws, as the chat service handed them in
  // the metadata: the inline styles, a spoiler, a text link and a bare auto link on one line (8), a pre with its
  // language on another (9), and a plain and an expandable quote on a third (10). Offsets are UTF-16 code units
  // into the metadata's own words, which stand at the head of the stored text here (base 0).
  const inlineWords = "bold italic under strike code docs secret https://plain.example end";
  const inlineEntities = formatEntities(inlineWords, [
    ["bold", "bold"], ["italic", "italic"], ["under", "underline"], ["strike", "strikethrough"], ["code", "code"],
    ["docs", "text_link", { url: "https://example.org/format" }], ["secret", "spoiler"]
  ]);
  const preWords = "before\nlet x = 1\ny = 2\nafter";
  const preEntities = formatEntities(preWords, [["let x = 1\ny = 2", "pre", { language: "python" }]]);
  const quoteWords = "lead\nquoted one\nquoted two\nfold head\nfold second\nfold third\nfold fourth\ntrail";
  const quoteEntities = formatEntities(quoteWords, [
    ["quoted one\nquoted two", "blockquote"], ["fold head\nfold second\nfold third\nfold fourth", "expandable_blockquote"]
  ]);
  // The words of a message carrying inline URL buttons under them (33).
  const buttonWords = "words with links under them";
  // A long message with an expandable quote between its words and a long closing paragraph (34).
  const foldedWords = Array.from({ length: 8 }, (_, at) => `held line ${at + 1} of the part that folds away`).join("\n");
  const longWords = `the opening words of a long note\nwritten over two lines\n${foldedWords}\nand a closing paragraph that runs on well past one line of the bubble, word after word, so that it wraps several times and its last line comes to stand beside the time it was sent at the foot of the bubble.`;
  // A note whose words end with an expandable quote (35), so the quote's fold mark stands where the time does.
  const foldedEnd = Array.from({ length: 5 }, (_, at) => `held line ${at + 1} of the part that folds away`).join("\n");
  const endingWords = `a short note that ends in its quote\n${foldedEnd}`;
  // A note whose words end with a code block (36), so the time stands in a row under the block.
  const codeEnd = "let x = 1\ny = 2";
  const codeWords = `a short note that ends in its code\n${codeEnd}`;
  const mediaLine = [
    ...[1, 2, 3].map((id) => shown(id, { album: 1, imagePath: `images/${MEDIA_CHAT}/${id}.jpg` })),
    shown(4, { kind: "sticker", files: [{ kind: "sticker", source: "sticker-1.tgs", storedPath: "kept", collectedAt: LINE_AT }] }),
    shown(5, { files: [{ kind: "animation", source: "video.mp4", storedPath: "kept", collectedAt: LINE_AT }] }),
    shown(7, { text: "words deleted on the messenger", deletedAt: LINE_AT - 100 }),
    shown(40, { text: "[Photo]", imagePath: `images/${MEDIA_CHAT}/40.jpg`, deletedAt: LINE_AT - 90 }),
    shown(6, { text: "reacted to", reactions: [{ emoji: "\u{1F44D}", by: "1" }, { emoji: "\u{1F44D}", by: "7" }, { emoji: "\u{2764}\u{FE0F}", by: "8" }] }),
    shown(8, { text: inlineWords }),
    shown(9, { text: preWords }),
    shown(10, { text: quoteWords }),
    shown(33, { text: buttonWords }),
    shown(34, { text: longWords }),
    shown(35, { text: endingWords }),
    shown(36, { text: codeWords }),
    ...[11, 12].map((id) => shown(id, { text: id === 11 ? "a caption under the video" : "", files: [{ kind: "video", source: VIDEOS[id]!.name, storedPath: "kept", collectedAt: LINE_AT }] })),
    ...[13, 14, 15].map((id) => {
      const file = FILE_LINES[id]!;

      return shown(id, {
        text: id === 13 ? "the notes from the review" : "",
        files: [{ kind: file.kind, source: file.name, storedPath: file.kept ? "kept" : null, collectedAt: LINE_AT }]
      });
    }),
    // A person's link and the reader's own, each to a page the stand-in serves at its own address.
    shown(30, { text: `the page ${new URL(request.url).origin}/link-page is worth a look` }),
    shown(31, { text: `${new URL(request.url).origin}/link-page/plain`, senderId: PICTURES_SENDER, senderName: "pictures" }),
    // A link inside words long enough to widen the bubble past the card's least width.
    shown(32, {
      text: `a longer note about the page, running on well past the width a card asks for on its own, ${new URL(request.url).origin}/link-page/plain and then some words after it`
    }),
    ...SQUARE_PICTURES.map((id) => shown(id, {
      text: "a caption under the picture, long enough to wrap onto several lines in a bubble as wide as its picture", imagePath: `images/${MEDIA_CHAT}/${id}.jpg`,
      ...(id === 17 ? { senderId: PICTURES_SENDER, senderName: "pictures" } : {})
    }))
  ];
  const formats: Record<number, { text: string; entities: Record<string, unknown>[]; buttons?: { text: string; url: string }[] }> = {
    8: { text: inlineWords, entities: inlineEntities },
    9: { text: preWords, entities: preEntities },
    10: { text: quoteWords, entities: quoteEntities },
    34: { text: longWords, entities: formatEntities(longWords, [[foldedWords, "expandable_blockquote"]]) },
    35: { text: endingWords, entities: formatEntities(endingWords, [[foldedEnd, "expandable_blockquote"]]) },
    36: { text: codeWords, entities: formatEntities(codeWords, [[codeEnd, "pre", { language: "python" }]]) },
    33: {
      text: buttonWords,
      entities: [],
      buttons: [
        { text: "the first page", url: "https://example.org/buttons/first" },
        { text: "a file button", url: "ftp://example.org/not-a-page" },
        { text: "the second page", url: "https://example.org/buttons/second" }
      ]
    }
  };

  if (path === `/rooms/${MEDIA_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? mediaLine : mediaLine.filter((one) => one.id > Number(after)), more: false });
  }

  const mediaAsked = new RegExp(`^/rooms/${MEDIA_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

  if (mediaAsked !== null) {
    const id = Number(mediaAsked[1]);

    if (mediaAsked[2] === "/picture") return new Response(SQUARE_PICTURES.includes(id) ? SQUARE : TALL, { headers: { "content-type": "image/svg+xml" } });
    if (mediaAsked[2] === "/metadata") return Response.json({ metadata: id === 4 ? { sticker: { emoji: "\u{1F600}" } } : VIDEOS[id] ? { attachment: VIDEOS[id].shape } : (formats[id] ?? null) });
    if (mediaAsked[2] === "/files" && mediaAsked[3] === undefined) {
      const files = id === 4
        ? [{ place: 0, kind: "sticker", name: "sticker-1.tgs", size: STICKER.byteLength, type: "application/x-tgsticker", kept: true }]
        : id === 5 ? [{ place: 0, kind: "animation", name: "video.mp4", size: 4, type: "video/mp4", kept: true }]
        : VIDEOS[id] ? [{ place: 0, kind: "video", name: VIDEOS[id].name, size: VIDEOS[id].bytes.byteLength, type: "video/webm", kept: true }]
        : FILE_LINES[id] ? [{ place: 0, ...FILE_LINES[id] }] : [];

      return Response.json({ items: files, more: false });
    }
    if (mediaAsked[2] === "/files" && VIDEOS[id]) return new Response(VIDEOS[id].bytes, { headers: { "content-type": "video/webm" } });
    if (mediaAsked[2] === "/files") return new Response(id === 4 ? STICKER : new Uint8Array(4), { headers: { "content-type": id === 4 ? "application/x-tgsticker" : "video/mp4" } });

    return Response.json(mediaLine.find((one) => one.id === id) ?? mediaLine[0]);
  }

  const stickerRoom = { ...room, id: STICKER_CHAT, title: "sticker-room", ownerRoom: false, workRoom: STICKER_CHAT, lastMessageAt: LINE_AT - 400 };
  const stickerLine = [1, 2, 3, 4, 5, 6, 7, 8, GATHERING_STICKER].map((id) => ({
    id, room: STICKER_CHAT, sentAt: LINE_AT - 3_000 + id, kind: id === GATHERING_STICKER ? null : "sticker",
    ...(id === 7 ? { senderId: STICKERS_SENDER, senderName: "stickers" } : { senderId: 7, senderName: "person-b" }),
    text: id === 5 ? "words sent with the emoticon" : id === 7 ? "ok" : id === GATHERING_STICKER ? `[Sticker ${GATHERING_EMOJI}]` : "", imagePath: EMOTICON_MESSAGES.includes(id) ? `images/${STICKER_CHAT}/${id}.webp` : null,
    replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null,
    files: STICKER_FILES[id] ? [{ kind: "sticker", source: STICKER_FILES[id].name, storedPath: "kept", collectedAt: LINE_AT }] : []
  }));

  if (path === `/rooms/${STICKER_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? stickerLine : stickerLine.filter((one) => one.id > Number(after)), more: false });
  }

  const stickerAsked = new RegExp(`^/rooms/${STICKER_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

  if (stickerAsked !== null) {
    const id = Number(stickerAsked[1]);
    const file = STICKER_FILES[id];

    if (stickerAsked[2] === "/picture") return new Response(EMOTICON, { headers: { "content-type": "image/webp" } });
    if (stickerAsked[2] === "/metadata") {
      return Response.json({ metadata: id === GATHERING_STICKER ? { text: "", entities: [], sticker: { emoji: GATHERING_EMOJI, is_animated: true, is_video: false } } : null });
    }
    if (stickerAsked[2] === "/files" && stickerAsked[3] === undefined) {
      return Response.json({ items: file ? [{ place: 0, kind: "sticker", name: file.name, size: file.bytes.byteLength, type: file.type, kept: true }] : [], more: false });
    }
    if (stickerAsked[2] === "/files" && file) return new Response(file.bytes, { headers: { "content-type": file.type } });

    return Response.json(stickerLine.find((one) => one.id === id) ?? stickerLine[0]);
  }

  // The session-acts and stickers accounts each have a linked sender standing in this room, which lets them
  // read it (docs/web.md, 「Access」).
  const loneRoom = { ...room, id: LONE_CHAT, title: "pictures-room", ownerRoom: false, workRoom: LONE_CHAT, lastMessageAt: LINE_AT - 300, senders: [SESSION_SENDER, STICKERS_SENDER] };
  const loneLine = Object.entries(LONE_PICTURES).map(([key, lone]) => {
    const id = Number(key);

    return {
      id, room: LONE_CHAT, sentAt: LINE_AT - 2_000 + id, kind: null,
      ...(lone.senderId === undefined ? { senderId: 7, senderName: "person-b" } : { senderId: lone.senderId, senderName: "stickers" }),
      text: lone.text, imagePath: lone.picture === undefined ? null : `images/${LONE_CHAT}/${id}.svg`,
      replyToMessageId: lone.replyTo ?? null, answerSeconds: null, round: null, album: null, via: null,
      files: lone.filed !== undefined
        ? [{ kind: lone.filed.kind, source: lone.filed.name, storedPath: "kept", collectedAt: LINE_AT }]
        : lone.animation === undefined ? [] : [{ kind: "animation", source: "gif.mp4", storedPath: "kept", collectedAt: LINE_AT }]
    };
  });

  // The record room is the default one-to-one room of agent-a; no other room is any supervisor's. Clearing a room's
  // record answers what went, and a console that asked it said the room cleared (tests/browser/session-acts.test.ts).
  const ownRoomOf = /^\/rooms\/(-?\d+)\/own-room$/.exec(path);

  if (ownRoomOf !== null && request.method === "GET") return Response.json({ supervisor: Number(ownRoomOf[1]) === RECORD_CHAT ? "agent-a" : null });
  if (request.method === "DELETE" && /^\/rooms\/-?\d+\/messages$/.test(path)) return Response.json({ messages: 1, files: 0 });
  if (path === `/rooms/${LONE_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? loneLine : loneLine.filter((one) => one.id > Number(after)), more: false });
  }

  const loneAsked = new RegExp(`^/rooms/${LONE_CHAT}/messages/(\\d+)(/[a-z]+)?(/\\d+)?$`).exec(path);

  if (loneAsked !== null) {
    const id = Number(loneAsked[1]);
    const lone = LONE_PICTURES[id];

    if (loneAsked[2] === "/picture" && lone?.picture !== undefined) return new Response(lone.picture, { headers: { "content-type": "image/svg+xml" } });
    if (loneAsked[2] === "/picture") return Response.json({ code: "not-found", error: "no picture is kept" }, { status: 404 });
    if (loneAsked[2] === "/metadata") {
      const shape = lone?.filed?.kind === "video" ? VIDEOS[11]!.shape : lone?.animation;

      return Response.json({ metadata: shape === undefined ? null : { attachment: shape } });
    }
    if (loneAsked[2] === "/files" && loneAsked[3] === undefined) {
      if (lone?.filed !== undefined) {
        const type = lone.filed.kind === "video" ? "video/webm" : "video/mp4";

        return Response.json({ items: [{ place: 0, kind: lone.filed.kind, name: lone.filed.name, size: VIDEOS[11]!.bytes.byteLength, type, kept: true }], more: false });
      }

      return Response.json({ items: lone?.animation === undefined ? [] : [{ place: 0, kind: "animation", name: "gif.mp4", size: VIDEOS[11]!.bytes.byteLength, type: "video/webm", kept: true }], more: false });
    }
    if (loneAsked[2] === "/files") return new Response(VIDEOS[11]!.bytes, { headers: { "content-type": "video/webm" } });

    return Response.json(loneLine.find((one) => one.id === id) ?? loneLine[0]);
  }

  const listed = { ...room, id: NUMBERED_CHAT, title: "numbered-room", ownerRoom: false, listened: false, workRoom: NUMBERED_CHAT, lastMessageAt: LINE_AT - 100, messageCount: 1, senders: [1], added: numbered.added };

  // The one chat service rooms are added from, listing its account's rooms and the contacts of the account a listing
  // names, starting a one-to-one, finding people by name and reading a room's past back; and a second that does none of it, which the
  // rooms read back to their oldest line are on. The room's record stands first, as the receiver lists it, under its
  // own English label, which the console never shows.
  if (path === "/providers") {
    return Response.json({
      items: [
        { key: "record", label: "the room's record", can: ["text", "photo", "document"], listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false },
        { key: "chat-a", label: "Chat A", can: ["text", "history"], listsRooms: true, listsContacts: true, startsChats: true, startsGroups: false, findsPeople: true },
        { key: "chat-b", label: "Chat B", can: ["text"], listsRooms: false, listsContacts: false, startsChats: false, startsGroups: false, fileBytes: CHAT_B_FILE_BYTES, signIn: { secret: "chat-b-sign-in", fields: ["login", "code", "token"] } }
      ],
      more: false
    });
  }
  if (path === "/providers/chat-a/rooms") {
    return Response.json({
      items: [
        { id: NUMBERED_CHAT, title: "numbered-room", kind: "group", privateTo: null, held: true, added: numbered.added, keep: roomKeeping.get(NUMBERED_CHAT) ?? null },
        { id: QUIET_CHAT, title: "quiet-room", kind: "group", privateTo: null, held: false, added: false, keep: roomKeeping.get(QUIET_CHAT) ?? null }
      ],
      more: false
    });
  }
  const keepingOf = /^\/providers\/(chat-a|chat-b)\/keeping$/.exec(path);
  if (keepingOf !== null) {
    const service = `${keepingOf[1]!}:${new URL(request.url).searchParams.get("account") ?? ""}`;

    if (request.method === "PUT") {
      const body = (await request.json()) as { keep?: unknown };

      if (typeof body.keep !== "boolean") return Response.json({ code: "bad-request", error: "keep is true or false." }, { status: 400 });
      serviceKeeping.set(service, body.keep);
    }

    return Response.json({ keep: serviceKeeping.get(service) ?? true });
  }
  const roomKeepingOf = /^\/rooms\/(-?\d+)\/keeping$/.exec(path);
  if (roomKeepingOf !== null && request.method === "PUT") {
    const room = Number(roomKeepingOf[1]);
    const body = (await request.json()) as { keep?: unknown };

    if (body.keep === null) roomKeeping.delete(room);
    else if (typeof body.keep === "boolean") roomKeeping.set(room, body.keep);
    else return Response.json({ code: "bad-request", error: "keep is true, false or null." }, { status: 400 });

    return Response.json({ keep: roomKeeping.get(room) ?? null });
  }
  // Its one contact is named by the account the listing was asked for, so a screen shows whose contacts it read.
  if (path === "/providers/chat-a/contacts") {
    const account = new URL(request.url).searchParams.get("accountId");

    return Response.json({ items: [{ id: 61, name: account === null ? "contact-of-service" : `contact-of-account-${account}`, kind: "person", roomId: null, held: false, added: false }], more: false });
  }
  // People beyond the contacts are found by name: two of the same name for "far-person", and nobody for any other
  // name.
  if (path === "/providers/chat-a/people") {
    const name = new URL(request.url).searchParams.get("name") ?? "";

    return Response.json({
      items: name === "far-person" ? [71, 72].map((id) => ({ id, name: "far-person", kind: "person", roomId: null, held: false, added: false })) : [],
      more: false
    });
  }
  if (path === "/rooms" && request.method === "POST") {
    const body = (await request.json()) as { roomId?: number };

    if (body.roomId !== NUMBERED_CHAT) return Response.json({ code: "room-unknown", error: "the service does not hold the room" }, { status: 409 });
    if (numbered.added) return Response.json({ code: "room-added", error: "the room is added" }, { status: 409 });
    numbered.added = true;

    return Response.json({ ...listed, added: true }, { status: 201 });
  }
  if (path === `/rooms/${NUMBERED_CHAT}` && request.method === "DELETE") {
    numbered.added = false;

    return Response.json({ goes: [], stays: [], pictures: [], settings: [], folders: [], warned: [], units: [], taken: [], cleared: [], holders: [], couldNot: [] });
  }
  const placeRoom = { ...room, id: PLACE_CHAT, title: "places-room", ownerRoom: false, workRoom: PLACE_CHAT, lastMessageAt: LINE_AT - 600 };
  const placeLine = [
    {
      id: 1, senderId: 7, senderName: "person-b", text: "[Live location] 37.5665, 126.978 https://maps.google.com/?q=37.5665,126.978",
      place: { latitude: 37.5665, longitude: 126.978, live: true }
    },
    {
      id: 2, senderId: PICTURES_SENDER, senderName: "pictures", text: "[Venue] A venue https://maps.google.com/?q=-33.8568,151.2153",
      place: { latitude: -33.8568, longitude: 151.2153, live: false, title: "A venue with a name long enough to wrap onto a second line of its card", address: "1 Example Street, Example District, Example City 00000" }
    }
  ].map((one) => ({ ...one, room: PLACE_CHAT, sentAt: LINE_AT - 600 + one.id, imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [] }));

  if (path === `/rooms/${PLACE_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? placeLine : placeLine.filter((one) => one.id > Number(after)), more: false });
  }

  // Every room the receiver reads carries whose private room it is.
  const ownBmoRoom = { ...room, id: OWN_BMO_CHAT, title: OWN_BMO_PERSON, ownerRoom: false, workRoom: OWN_BMO_CHAT, supervisors: [OWN_BMO], lastMessageAt: LINE_AT - 400 };
  const every = [room, listed, behind, recorded, media, stickerRoom, loneRoom, placeRoom, { ...room, id: HIGH_ROOM, title: "high-room", ownerRoom: false, workRoom: HIGH_ROOM, lastMessageAt: LINE_AT - 200 }, privateRoom, overlayRoom, ownBmoRoom]
    .map((one) => ({ ...one, ...privacyOf(one.id) }));

  if (path === "/rooms") return Response.json({ items: every, more: false });
  // No account and no unit leads a room the stand-in reads, but the record room, which the room-info account leads.
  const led = /^\/rooms\/(-?\d+)\/leaders$/.exec(path);

  if (led !== null) {
    const id = Number(led[1]);

    if (!every.some((one) => one.id === id)) return Response.json({ code: "not-found", error: `no room ${id}` }, { status: 404 });

    const leader = id === RECORD_CHAT ? roomInfoAccount : id === LONE_CHAT ? state.sessionAccount : id === NUMBERED_CHAT ? sidebarAccount : null;

    return Response.json({ room: id, leaders: leader === null ? [] : [leader], units: [] });
  }
  // Nor has any account been let into one in the console, so the account service's let-in check reads no members.
  const membered = /^\/rooms\/(-?\d+)\/accounts$/.exec(path);

  if (membered !== null && request.method === "GET") {
    const id = Number(membered[1]);

    if (!every.some((one) => one.id === id)) return Response.json({ code: "not-found", error: `no room ${id}` }, { status: 404 });

    return Response.json({ accounts: [] });
  }
  // The rooms each account reads by its console memberships: the private room for its account alone, none for any
  // other, so the fixture administrators read the rooms on the listen list as the deployment's (docs/web.md,
  // 「Access」); and the record room, the two rooms read back to their oldest line and the room of system lines, which stand on no
  // listen list, for every account, since an administrator reads no room that is neither his own nor the
  // deployment's.
  const member = /^\/accounts\/(\d+)\/rooms$/.exec(path);

  if (member !== null) {
    const account = Number(member[1]);

    return Response.json({
      rooms: [
        ...(account === PRIVATE_ACCOUNT
          ? [PRIVATE_CHAT]
          : account === ownBmoAccount
            ? [OWN_BMO_CHAT]
            : account === activity.account
              ? [UNREAD_CHAT]
              : account === overlayAccount
                ? [OVERLAY_CHAT]
                : []),
        ...(account === state.placesAccount ? [PLACE_CHAT] : []),
        ...(account === sidebarAccount ? [UNREAD_CHAT, ...(numbered.added ? [NUMBERED_CHAT] : [])] : []),
        RECORD_CHAT,
        PAST_CHAT,
        PAGED_CHAT,
        SYSTEM_ROOM
      ]
    });
  }
  if (path === `/rooms/${PRIVATE_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? privateLine : privateLine.filter((one) => one.id > Number(after)), more: false });
  }
  // The record's hits of a phrase over the whole room, the deleted message's cleared words holding none.
  if (path === `/rooms/${RECORD_CHAT}/message-hits`) {
    const phrase = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase();

    return Response.json({ items: phrase === "" ? [] : record.filter((one) => one.text.toLowerCase().includes(phrase)).map((one) => one.id) });
  }
  if (path === `/rooms/${RECORD_CHAT}/messages`) {
    const after = new URL(request.url).searchParams.get("after");

    return Response.json({ items: after === null ? record : record.filter((one) => one.id > Number(after)), more: false });
  }
  // The room the console made stands on its own record, with two messengers' roads beside it, and none of the roads
  // it is on declares a limit on a file, so it takes a file of any size.
  if (path === `/rooms/${RECORD_CHAT}/providers`) return Response.json({ providers: ["record", "chat-a", "chat-b"], chosen: true, fileLimit: null });
  // Files said there, kept as the receiver keeps them: each named for the bytes it should carry (`<n>.bin`), and
  // answered sent where that many came, or not sent with how many did, so the screen says a file cut on its way.
  if (path === `/rooms/${RECORD_CHAT}/word-files` && request.method === "POST") {
    const form = await request.formData();
    const files = form.getAll("file").filter((one): one is File => one instanceof File);
    const sent = files.filter((one) => one.size === Number(one.name.split(".")[0]));
    const cut = files.filter((one) => !sent.includes(one));

    return Response.json({
      sent: sent.map((one, index) => ({ name: one.name, id: 70_000 + index })),
      checking: [],
      failed: cut.map((one) => ({ name: one.name, reason: { kind: "refused", reason: `${one.size} bytes came` } }))
    });
  }
  // The record room's pinned message, for the top bar's pinned button.
  if (path === `/rooms/${RECORD_CHAT}/pins`) {
    return Response.json({ items: [{ id: -1, senderName: "owner", text: "record -1", pinnedAt: LINE_AT - 500 }], more: false });
  }
  // The default answerer, answering the two rooms that name no supervisor; each other supervisor answers the one
  // private room of its own account, and nothing else.
  if (path === "/default-answerer") return Response.json({ supervisor: "agent-a" });
  // A supervisor removed as the receiver removes it: the person-agents file's spare one goes, a seeded one is
  // refused, and any other stands nowhere.
  if (request.method === "DELETE" && /^\/supervisors\/[^/]+$/.test(path)) {
    const name = decodeURIComponent(path.slice("/supervisors/".length));
    const held = AGENTS_SUBJECT_SUPERVISORS.find((one) => one.name === name && !supervisorsGone.has(one.name));

    if (held === undefined) return Response.json({ code: "not-found", error: "No such supervisor" }, { status: 404 });
    if (held.seeded) return Response.json({ code: "supervisor-seeded", error: "The deployment seeds this supervisor" }, { status: 409 });

    supervisorsGone.add(name);

    return new Response(null, { status: 204 });
  }
  if (/^\/supervisors\/[^/]+\/rooms$/.test(path)) {
    const answered = ANSWERED_ROOMS[decodeURIComponent(path.slice("/supervisors/".length, -"/rooms".length))] ?? [];

    return Response.json({ items: answered.map((one) => ({ ...one, named: false, alone: true })), more: false });
  }
  // A supervisor's one session handed over (the receiver's docs/api.md, 「Handovers」): answered only where the ask
  // carries a reason, the asking account and the room it was asked from as the console hands them on, so a notice
  // saying it was asked shows the ask arrived whole (tests/browser/session-acts.test.ts).
  const handover = /^\/handovers\/([^/]+)$/.exec(path)?.[1];

  if (handover !== undefined && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (handover !== "agent-a") return Response.json({ code: "not-found", error: "no such agent" }, { status: 404 });
    if (typeof body.reason !== "string" || body.reason.trim() === "" || typeof body.by !== "number" || (body.room !== undefined && typeof body.room !== "number")) {
      return Response.json({ code: "bad-request", error: "a handover carries a reason, by and a room" }, { status: 400 });
    }

    return Response.json({ agentName: handover, sessionReason: "asked" }, { status: 202 });
  }
  if (path === `/rooms/${RECORD_CHAT}/answerers`) return Response.json({ default: "agent-a", items: [{ agentName: "agent-a", defaultAnswerer: true }], more: false, voice: "agent-a" });
  if (path === `/rooms/${OWNER_CHAT}/own-number`) return Response.json({ number: new URL(request.url).searchParams.get("agentName") === "agent-a" ? AGENT_FACE : null });
  // The picture set for agent-a in the console, the only face an agent wears (docs/web.md, 「Profile photos」).
  if (path === "/avatars") return Response.json({ items: [{ kind: "person", id: AGENT_FACE, takenAt: LINE_AT, set: true }], more: false });
  if (path === `/people/${AGENT_FACE}/avatar`) return new Response(PIXEL, { headers: { "content-type": "image/png" } });
  if (path === `/rooms/${UNREAD_CHAT}/messages`) {
    const query = new URL(request.url).searchParams;
    const after = query.get("after");
    const before = query.get("before");
    // The newest message, asked for alone, is the first while the line is still growing; the room's own reads
    // walk the whole line by the exact ids.
    const items = after !== null
      ? line.filter((one) => BigInt(one.id) > BigInt(after))
      : before !== null
        ? line.filter((one) => BigInt(one.id) < BigInt(before))
        : query.get("limit") === "1" ? line.slice(0, 1) : line;

    return Response.json({ items: items.map((one) => one.message), more: false });
  }

  const message = new RegExp(`^/rooms/${UNREAD_CHAT}/messages/(-?\\d+)$`).exec(path);

  if (message !== null) {
    const found = line.find((one) => one.id === message[1]);

    return found === undefined ? Response.json({ code: "not-found", error: "no such message" }, { status: 404 }) : Response.json(found.message);
  }

  // The KakaoTalk-sized room: a line longer than a page, numbered past 2^53, every id written as its exact digits,
  // read page by page past and before a message, a message at a time, its pictures walked by the picture viewer, a
  // reaction kept on the message it names and the owner's words kept with the message they answer. A cursor or an
  // id that names no message of the line is refused, as the receiver refuses one.
  const highLine = () => {
    const kept = (id: string, at: number, over: Record<string, unknown>) => ({
      id: rawNumber(id), room: HIGH_ROOM, senderId: 7, senderName: "person-b", sentAt: LINE_AT - 60_000 + at * 1_000, text: highWords(at),
      imagePath: null, replyToMessageId: null, answerSeconds: null, round: null, album: null, via: null, files: [],
      reactions: high.reactions.has(id) ? [{ emoji: high.reactions.get(id), by: "7" }] : [], ...over
    });
    const pictured = (at: number) => ({ imagePath: `images/${HIGH_ROOM}/${at}.jpg`, text: "" });

    return [
      ...HIGH_LINE.map((id, at) => ({
        id,
        message: kept(id, at, {
          ...(HIGH_ALBUM.includes(at) ? { ...pictured(at), album: rawNumber(HIGH_LINE[HIGH_ALBUM[0]!]!) } : {}),
          ...(at === HIGH_PICTURE ? pictured(at) : {}),
          ...(at === HIGH_FILE ? { files: [{ kind: "document", source: HIGH_FILE_NAME, storedPath: "kept", collectedAt: LINE_AT }] } : {}),
          ...(at === HIGH_LINE.length - 1 ? { replyToMessageId: rawNumber(HIGH_LINE[HIGH_ANSWERED]!) } : {})
        })
      })),
      ...high.said.map((one, nth) => ({
        id: one.id,
        message: kept(one.id, HIGH_LINE.length + nth, { senderId: HIGH_SPEAKER, senderName: one.name, text: one.text, replyToMessageId: one.replyTo === null ? null : rawNumber(one.replyTo) })
      }))
    ];
  };
  const unknownMessage = () => Response.json({ code: "not-found", error: "no such message" }, { status: 404 });

  if (path === `/rooms/${HIGH_ROOM}/messages` || path === `/rooms/${HIGH_ROOM}/pictures`) {
    const query = new URL(request.url).searchParams;
    const limit = Number(query.get("limit") ?? 30);
    const pictures = path.endsWith("/pictures");
    const rows = pictures ? highLine().filter((one) => one.message.imagePath !== null) : highLine();
    const place = (id: string) => rows.findIndex((one) => one.id === id);
    const [at, after, before] = [query.get("at"), query.get("after"), query.get("before")];
    const named = at ?? after ?? before;

    if (named !== null && place(named) === -1) return unknownMessage();

    const [from, to] = at !== null
      ? [place(at), place(at) + 1]
      : after !== null
        ? [place(after) + 1, Math.min(rows.length, place(after) + 1 + limit)]
        : before !== null
          ? [Math.max(0, place(before) - limit), place(before)]
          : [Math.max(0, rows.length - limit), rows.length];
    const more = after !== null ? to < rows.length : at === null && from > 0;
    const items = rows.slice(from, to).map((one) => one.message);

    if (!pictures) return Response.json({ items, more });

    return Response.json({
      items: items.map((one) => ({
        id: one.id, album: one.album, senderName: one.senderName, sentAt: one.sentAt, text: one.text,
        file: { bytes: TALL.byteLength, name: `${one.imagePath}`, type: "image/svg+xml" }
      })),
      more,
      before: from,
      total: rows.length
    });
  }

  const highAsked = new RegExp(`^/rooms/${HIGH_ROOM}/messages/(-?\\d+)(/[a-z0-9/]+)?$`).exec(path);

  if (highAsked !== null) {
    const id = highAsked[1]!;
    const found = highLine().find((one) => one.id === id);

    if (found === undefined) return unknownMessage();

    switch (highAsked[2] ?? "") {
      case "/picture":
        return new Response(TALL, { headers: { "content-type": "image/svg+xml" } });
      case "/files":
        return Response.json({ items: id === HIGH_LINE[HIGH_FILE] ? [{ place: 0, kind: "document", name: HIGH_FILE_NAME, size: HIGH_FILE_WORDS.length, type: "text/plain", kept: true }] : [], more: false });
      case "/files/0":
        return id === HIGH_LINE[HIGH_FILE] ? new Response(HIGH_FILE_WORDS, { headers: { "content-type": "text/plain" } }) : unknownMessage();
      case "/metadata":
        return Response.json({ metadata: null });
      case "/sender-is-owner":
        return Response.json({ owner: false });
      case "/reactions/mine":
        if (request.method === "PUT") high.reactions.set(id, ((await request.json()) as { emoji: string }).emoji);
        else high.reactions.delete(id);

        return Response.json(highLine().find((one) => one.id === id)!.message);
      default:
        return Response.json(found.message);
    }
  }
  // Words an account says in that room, the owner's account among them, which the receiver files under the
  // account's own sender with the name it is shown by.
  if (path === `/rooms/${HIGH_ROOM}/words` && request.method === "POST") {
    // The message a reply answers is read from the digits the console wrote, as the receiver reads a 64-bit id.
    const body = JSON.parse(await request.clone().text(), (key: string, value: unknown, context?: { source?: string }) =>
      key === "replyTo" && typeof value === "number" ? context?.source : value
    ) as { name?: string; text?: string; replyTo?: string | null };

    if (body.replyTo != null && !highLine().some((one) => one.id === body.replyTo)) {
      return Response.json({ code: "reply-missing", error: "the archive holds no such message" }, { status: 409 });
    }

    const id = highSent(high.said.length);

    high.said.push({ id, name: body.name ?? "", text: body.text ?? "", replyTo: body.replyTo ?? null });

    return Response.json({ id: rawNumber(id) });
  }
  // The names people last went by: the media room's reactor with no words in its line goes by one.
  if (path === "/people") {
    const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",");

    return Response.json({ items: ids.filter((id) => id === "8").map((id) => ({ id: Number(id), name: "person-c" })), more: false });
  }

  const paged = pagedRoom(path, new URL(request.url).searchParams) ?? systemRoom(path, LINE_AT);

  if (paged !== null) return paged;

  const at = /^\/rooms\/(-?\d+)(\/[^/]+(?:\/[^/]+)?)?$/.exec(path);

  if (at === null) return null;

  switch (at[2] ?? "") {
    case "": {
      const chat = Number(at[1]);

      return request.method === "GET" ? Response.json(every.find((one) => one.id === chat) ?? { ...room, id: chat, ownerRoom: false, ...privacyOf(chat) }) : null;
    }
    case "/title":
      return Response.json({ title: null });
    case "/messages":
      return Response.json({ items: [], more: false });
    case "/day-start":
      return Response.json({ messageId: null });
    case "/answerers":
      return Response.json({ default: "", items: [], more: false, voice: "" });
    // A room the stand-in numbers no chat service of its own stands on the record alone, which declares no limit
    // on a file; the chat service's rooms it answers elsewhere name their own roads beside it.
    case "/providers":
      return Response.json({ providers: ["record"], chosen: false, fileLimit: null });
    case "/own-number":
      return Response.json({ number: null });
    case "/window":
      return Response.json({ closesAt: null, openForMs: 0 });
    case "/pictures":
      return Response.json({ items: [], more: false });
    case "/figures":
      return Response.json({
        room: Number(at[1]), messages: 12, fromPeople: 7, speakers: 1, firstAt: now - 86_400_000, lastAt: now - 60_000, lastAnswerAt: now - 120_000,
        top: [], byHour: Array.from({ length: 24 }, (_, hour) => (hour % 6 === 0 ? 2 : 0)), agents: []
      });
    default:
      return null;
  }
};
