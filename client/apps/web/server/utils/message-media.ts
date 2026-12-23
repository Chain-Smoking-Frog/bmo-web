import { mediaMark } from "#shared/text-marks";
import { wording } from "#shared/wording";

import { fileOut, messageFiles, playedKind } from "./media";
import { receiver, receiverCall } from "./receiver";

import type { ReceivedFile } from "./media";
import type { Marked, MediaKind } from "#shared/text-marks";
import type { ExactMessageId, MediaShape, MessageAttachment, TelegramButton, TelegramExpression, TelegramFormat, TelegramFormatKind } from "#shared/types";

// What a message carried, as the room screen draws it: its files, each with its size and type and whether it can be
// received, and its words read over the metadata the chat service handed over beside it (the receiver's
// `docs/boundary-api.md`, 「Reading a room」 and 「A message's files and picture」): the custom emoji and inline
// emoticons they drew, the formatting entities they were sent with, each placed on the same base where the
// metadata's words end the stored ones, and the web-address buttons attached under them. The browser sees no file's
// path and nothing of the chat service's own identifiers.

// The kinds of file a message's line stands, in the order its files stand.
const ATTACHED: readonly string[] = ["audio", "video", "animation", "document", "sticker"];

// The kinds of file that stand at the shape the chat service said they have, before they have loaded.
const SHAPED: readonly string[] = ["video", "animation"];

// A file the chat agent's own voice made is kept under a name of the deployment's, not one a person gave it.
const OWN_NAME = "bmo:";

// The head of the name a custom emoji's picture is kept under, its number after it: a file the words draw in place,
// never the message's sticker.
const EXPRESSION_NAME = "emoji-";

// What a file's line is called and plays as where only the mark says what the message carried.
const MARKED: Record<MediaKind, { label: string; kind: MessageAttachment["kind"] }> = {
  file: { label: "room.label.quote_file", kind: "document" },
  picture: { label: "room.label.quote_picture", kind: "document" },
  sticker: { label: "room.label.quote_sticker", kind: "document" },
  video: { label: "room.label.quote_video", kind: "video" },
  videoNote: { label: "room.label.quote_video", kind: "video" },
  gif: { label: "room.label.quote_video", kind: "video" },
  voice: { label: "room.label.voice_message", kind: "audio" },
  audio: { label: "room.label.voice_message", kind: "audio" }
};

/** Whether a message's page names any file the line would stand, so its files are worth asking for. */
export function carriesFiles(files: readonly { kind: string }[]): boolean {
  return files.some((file) => ATTACHED.includes(file.kind));
}

// One file of the message as its line stands it, with the kind it plays as.
interface Asset {
  file: ReceivedFile;
  attachment: MessageAttachment;
}

function assetOf(file: ReceivedFile): Asset {
  // A document that is a video or a sound plays as one, whatever its row calls it; the name it was sent under is
  // what says which.
  const played = file.kind === "document" ? playedKind(file.name) : null;
  const kind = (played ?? file.kind) as MessageAttachment["kind"];
  // A sound or a video in a form no browser plays can still be kept as a file.
  const out = fileOut(kind, file, false) ?? (kind === "audio" || kind === "video" ? fileOut(kind, file, true) : null);

  return {
    file,
    attachment: {
      id: file.place,
      kind,
      name: file.name.startsWith(OWN_NAME) ? wording("room.label.voice_message") : file.name,
      bytes: out === null ? null : file.size,
      type: out?.type ?? null,
      available: out !== null,
      // What a kept document is all the same, where its name says it is a video or a sound.
      ...(file.kind === "document" ? { impliedType: file.type } : {})
    }
  };
}

/** What a message carried as the room screen draws it: its files, the expressions and the formatting its words were
 * drawn with, and the emoji a sticker was sent for, or null where the message is no sticker or its chat service named
 * none. */
export interface MessageMedia {
  attachments: MessageAttachment[];
  expressions: TelegramExpression[];
  formats: TelegramFormat[];
  buttons: TelegramButton[];
  stickerEmoji: string | null;
}

/** A message's media, as the room screen draws it. `listedFiles` says whether the message's page named a file worth
 * listing, and `fileState` where the message's file stands while none is kept (the receiver's `docs/room-files.md`). */
export async function messageMedia(
  chatId: number,
  messageId: ExactMessageId,
  said: Marked,
  listedFiles: boolean,
  fileState: string | null,
  pictured: boolean
): Promise<MessageMedia> {
  const [files, metadata] = await Promise.all([
    listedFiles ? messageFiles(chatId, messageId) : Promise.resolve([] as ReceivedFile[]),
    receiverCall(
      receiver().GET("/rooms/{roomId}/messages/{messageId}/metadata", {
        params: { path: { roomId: chatId, messageId } }
      })
    )
      .then((answer) => answer.metadata)
      .catch(() => null)
  ]);
  const assets = files.filter((file) => ATTACHED.includes(file.kind)).map(assetOf);
  const described = typeof metadata === "object" && metadata !== null ? (metadata as Record<string, unknown>) : null;
  const shape = mediaShape(described?.attachment);
  // A sticker file is the message's sticker, whichever provider kept it, unless it is a custom emoji's picture; where a
  // message kept several, the last stands.
  const latestSticker = assets.filter((asset) => asset.file.kind === "sticker" && !asset.file.name.startsWith(EXPRESSION_NAME)).at(-1);
  const attachments = assets
    .filter((asset) => asset.file.kind !== "sticker" || asset === latestSticker)
    .map((asset) => (SHAPED.includes(asset.attachment.kind) && shape !== null ? { ...asset.attachment, shape } : asset.attachment));

  return {
    attachments: assets.length > 0 ? attachments : unreceivedOf(said, described, fileState, pictured),
    expressions: expressionsOf(said.text, described, assets),
    formats: formatsOf(said.text, described),
    buttons: buttonsOf(described),
    stickerEmoji: stickerEmojiOf(described)
  };
}

// The file a message's mark or metadata names while the receiver lists none, as its line stands it: awaited while
// it is being gathered, and one that cannot be received otherwise. A kept picture and a sticker's emoji are drawn in
// places of their own.
function unreceivedOf(said: Marked, metadata: Record<string, unknown> | null, fileState: string | null, pictured: boolean): MessageAttachment[] {
  if (said.literal === true) return [];

  const mark = mediaMark(said);
  const described = typeof metadata?.attachment === "object" && metadata.attachment !== null ? metadata.attachment : null;

  if (stickerEmojiOf(metadata) !== null || (mark === null && (described === null || metadata?.sticker))) return [];

  const { file_name, file_size, mime_type } = (described ?? {}) as { file_name?: unknown; file_size?: unknown; mime_type?: unknown };
  const type = typeof mime_type === "string" ? mime_type : "";

  if (pictured && (mark === null || mark.kind === "picture" || mark.kind === "sticker" || type.startsWith("image/"))) return [];

  const named = typeof file_name === "string" && file_name !== "" ? file_name : (mark?.name ?? null);

  if (mark === null && (named === null || type.startsWith("image/"))) return [];

  return [
    {
      id: 0,
      kind: (named === null ? null : playedKind(named))
        ?? (["audio", "video"] as const).find((kind) => type.startsWith(`${kind}/`))
        ?? (mark === null ? "document" : MARKED[mark.kind].kind),
      name: named ?? wording(MARKED[mark!.kind].label),
      bytes: typeof file_size === "number" ? file_size : null,
      type: null,
      available: false,
      awaiting: fileState === "gathering"
    }
  ];
}

// The emoji the sticker a message is was sent for, as the metadata names it under `sticker`, in the shape Telegram's
// both accounts hand a sticker over in (bmo-telegram's `docs/reader.md`); null where the metadata names none.
function stickerEmojiOf(metadata: Record<string, unknown> | null): string | null {
  const sticker = metadata?.sticker;

  if (typeof sticker !== "object" || sticker === null) return null;

  const { emoji } = sticker as { emoji?: unknown };

  return typeof emoji === "string" && emoji.trim() !== "" ? emoji.trim() : null;
}

// The metadata's own words and where they stand in the stored ones: the room's line may carry marks before them,
// so every offset of the metadata runs from the head of the stored words on this base. Null where the metadata
// holds no words the stored ones end with, or neither entities nor emoticons beside them.
function metadataWords(text: string, metadata: Record<string, unknown> | null): { words: string; base: number } | null {
  const raw = metadata?.text;
  const base = typeof raw === "string" && raw.length > 0 && text.endsWith(raw) ? text.length - raw.length : -1;

  return base < 0 || typeof raw !== "string" || !(Array.isArray(metadata?.entities) || Array.isArray(metadata?.emoticons))
    ? null
    : { words: raw, base };
}

// One stretch of the words a picture stands for, and how the picture is found among the message's files: a custom
// emoji by its number, an inline emoticon by its exact file name.
interface Drawn {
  offset: number;
  length: number;
  names: (file: string) => boolean;
}

function drawnOf(metadata: Record<string, unknown> | null): Drawn[] {
  const drawn: Drawn[] = [];

  for (const entity of Array.isArray(metadata?.entities) ? (metadata.entities as Record<string, unknown>[]) : []) {
    const emoji = typeof entity.custom_emoji_id === "string" ? entity.custom_emoji_id : "";

    if (entity.type === "custom_emoji" && /^\d+$/.test(emoji)) {
      drawn.push({ offset: Number(entity.offset), length: Number(entity.length), names: (file) => file.startsWith(`${EXPRESSION_NAME}${emoji}.`) });
    }
  }

  for (const emoticon of Array.isArray(metadata?.emoticons) ? (metadata.emoticons as Record<string, unknown>[]) : []) {
    const file = emoticon.file;

    if (typeof file === "string" && file.startsWith(EXPRESSION_NAME)) {
      drawn.push({ offset: Number(emoticon.offset), length: Number(emoticon.length), names: (name) => name === file });
    }
  }

  return drawn;
}

// The pictures a message's words drew in place, each over the stretch of the words it stands for. They are paired
// only with the words the chat service handed over as they were, since the room's line may carry marks before them.
function expressionsOf(text: string, metadata: Record<string, unknown> | null, assets: readonly Asset[]): TelegramExpression[] {
  const held = metadataWords(text, metadata);

  if (held === null) return [];

  const { words, base } = held;
  const expressions: TelegramExpression[] = [];
  let end = 0;

  for (const { offset, length, names } of drawnOf(metadata).sort((a, b) => a.offset - b.offset)) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < end || length <= 0 || offset + length > words.length) continue;

    const asset = assets.find((one) => names(one.file.name));

    if (asset?.attachment.available === true) {
      expressions.push({ offset: base + offset, length, attachment: asset.attachment });
      end = offset + length;
    }
  }

  return expressions;
}

// The formatting each entity type stands for, by the name the row carries it under. An entity of no kind listed
// here is left unread, as every entity was before the formatting was drawn.
const FORMAT_KINDS: Record<string, TelegramFormatKind> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strikethrough: "strikethrough",
  spoiler: "spoiler",
  code: "code",
  pre: "pre",
  text_link: "link",
  blockquote: "quote",
  expandable_blockquote: "expandable_quote"
};

// The formatting a message's words were sent with, each over the stretch of the words its entity covers, on the
// same base as the expressions. Entities nest and overlap as the chat sent them, so no one of them bounds the
// next; only one that could not stand in the metadata's words at all is dropped. A text link's address is carried
// only when it is an address to a web page.
function formatsOf(text: string, metadata: Record<string, unknown> | null): TelegramFormat[] {
  const held = metadataWords(text, metadata);

  if (held === null) return [];

  const { words, base } = held;
  const formats: TelegramFormat[] = [];

  for (const entity of Array.isArray(metadata?.entities) ? (metadata.entities as Record<string, unknown>[]) : []) {
    const kind = FORMAT_KINDS[String(entity.type) as string];
    const { offset, length } = entity as { offset: number; length: number };

    if (kind === undefined || !Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || length <= 0 ||
      offset < 0 || offset + length > words.length) continue;

    if (kind === "link") {
      const url = typeof entity.url === "string" ? entity.url : "";

      if (!/^https?:\/\//.test(url)) continue;

      formats.push({ offset: base + offset, length, kind, url });
      continue;
    }

    if (kind === "pre") {
      const language = typeof entity.language === "string" && entity.language !== "" ? entity.language : undefined;

      formats.push({ offset: base + offset, length, kind, ...(language === undefined ? {} : { language }) });
      continue;
    }

    formats.push({ offset: base + offset, length, kind });
  }

  return formats;
}

// The buttons a message attached under its words, in their order, each a web address with its words. A button naming no
// words or opening anything but a web page is left off.
function buttonsOf(metadata: Record<string, unknown> | null): TelegramButton[] {
  return (Array.isArray(metadata?.buttons) ? (metadata.buttons as Record<string, unknown>[]) : []).flatMap((button) => {
    const { text, url } = button as { text?: unknown; url?: unknown };

    return typeof text === "string" && text.trim() !== "" && typeof url === "string" && /^https?:\/\//.test(url)
      ? [{ text, url }]
      : [];
  });
}

// The shape a video or an animation stands in, as the chat service described it when it arrived: its own size, a round note's side,
// or failing both its thumbnail's, which is the same shape smaller. It is what lets the player or the animation hold its place before
// the file has said anything of itself.
function mediaShape(described: unknown): MediaShape | null {
  if (typeof described !== "object" || described === null) return null;

  const { length, thumbnail } = described as { length?: unknown; thumbnail?: unknown };

  return sized(described) ?? (typeof length === "number" && length > 0 ? { width: length, height: length } : null) ?? sized(thumbnail);
}

function sized(one: unknown): MediaShape | null {
  if (typeof one !== "object" || one === null) return null;

  const { width, height } = one as { width?: unknown; height?: unknown };

  return typeof width === "number" && typeof height === "number" && width > 0 && height > 0 ? { width, height } : null;
}
