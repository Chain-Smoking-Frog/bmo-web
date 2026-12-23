import data from "../i18n/data/ko.yaml";

// The marks a message's text opens with where it stands for something other than words, read from the data
// file beside the language pack, since the words are the language's and not the code's.

interface TextMarks {
  marks: {
    voice: string[];
    notice: string[];
    file: string[];
    picture: string[];
    sticker: string[];
    video: string[];
    video_note: string[];
    gif: string[];
    audio: string[];
    forwarded: string[];
    labels: { picture: string[]; pictures: string[]; video: string[]; sticker: string[] };
  };
  filed: { branch: string };
}

const MARKS = (data as TextMarks).marks;

/** The labels a chat client keeps as the whole text of a line that carried a thing and no words, each kind's every
 * label, matched whatever the letters' case: a picture, a count of pictures, a video and an emoticon. */
export const MEDIA_LABELS = {
  picture: labelPattern(MARKS.labels.picture),
  pictures: labelPattern(MARKS.labels.pictures),
  video: labelPattern(MARKS.labels.video),
  sticker: labelPattern(MARKS.labels.sticker)
};

/** A pattern matching a whole text that is one of the labels, `{n}` in one standing for a number. */
function labelPattern(labels: readonly string[]): RegExp {
  const alternatives = labels.map((label) => label.split("{n}").map(escaped).join(String.raw`\d+`));

  return new RegExp(`^(?:${alternatives.join("|")})$`, "iu");
}

/** The word a Claude Workflow's branch is filed under in the name a run stores, ahead of its number. */
export const BRANCH_WORD = (data as TextMarks).filed.branch;

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** What a mark at the head of a message says the message carried. */
export type MediaKind = "file" | "picture" | "sticker" | "video" | "videoNote" | "gif" | "voice" | "audio";

/** Words as their marks are read off them: `literal` where a mark at their head is only words somebody typed. */
export interface Marked {
  text: string;
  literal?: boolean;
}

export interface MediaMark {
  kind: MediaKind;
  // The file's name, where a file's or a sound's mark carries one.
  name: string | null;
  // Where the mark stands, behind the forward mark where the text opens with one, and how much of the text it takes.
  start: number;
  length: number;
}

const LENGTH = String.raw`\d+(?::\d{2})+`;
// A mark is the whole text, or a space or a line break follows it, as the receiver reads one.
const CLOSE = String.raw`\](?=\s|$)`;
const GAP = String.raw`(?:[:：] ?| )`;
const TIMED = new RegExp(`^(?: ${LENGTH})?${CLOSE}`);

// What may stand between each kind's word and the closing bracket.
const TAILS: Record<MediaKind, RegExp> = {
  file: new RegExp(`^(?:${GAP}(?<name>.+?))?${CLOSE}`),
  audio: new RegExp(`^(?:${GAP}(?!${LENGTH}\\])(?<name>.+?))?(?: ${LENGTH})?${CLOSE}`),
  picture: new RegExp(`^${CLOSE}`),
  sticker: new RegExp(`^(?:[:： ].*?)?${CLOSE}`),
  video: TIMED,
  videoNote: TIMED,
  gif: TIMED,
  voice: TIMED
};

// Every mark word with its kind, the longer first so that a word another one begins with does not take its place.
const MEDIA_WORDS = (
  [
    ["file", MARKS.file],
    ["picture", MARKS.picture],
    ["sticker", MARKS.sticker],
    ["video", MARKS.video],
    ["videoNote", MARKS.video_note],
    ["gif", MARKS.gif],
    ["voice", MARKS.voice],
    ["audio", MARKS.audio]
  ] as const
)
  .flatMap(([kind, words]) => words.map((word) => ({ kind, opening: `[${word}` })))
  .sort((one, other) => other.opening.length - one.opening.length);

const FORWARDED = new RegExp(`^\\[(?:${MARKS.forwarded.map(escaped).join("|")})(?:[:：] ?.*?)?\\] `);

/** The mark a text opens with for what its message carried, or null where it opens with none. */
export function mediaMark({ text, literal }: Marked): MediaMark | null {
  if (literal === true) return null;

  const start = FORWARDED.exec(text)?.[0].length ?? 0;

  for (const { kind, opening } of MEDIA_WORDS) {
    const tail = text.startsWith(opening, start) ? TAILS[kind].exec(text.slice(start + opening.length)) : null;

    if (tail !== null) return { kind, name: tail.groups?.name ?? null, start, length: opening.length + tail[0].length };
  }

  return null;
}

/** A text without the mark of what its message carried, and where the stretch taken out ends in the text. */
export function withoutMark(said: Marked): { words: string; start: number; end: number } {
  const { text } = said;
  const mark = mediaMark(said);

  if (mark === null) return { words: text, start: 0, end: 0 };

  const rest = text.slice(mark.start + mark.length).replace(/^\s+/, "");
  const head = text.slice(0, mark.start);

  return { words: rest === "" ? head.trimEnd() : head + rest, start: mark.start, end: text.length - rest.length };
}

/** The words of a row the archive kept, before the service's own lines were kept as fixed lines, as the service's
 * line opening with the notice mark: its words after the mark, or null for a row that is no such line. */
export function noticeWords(text: string): string | null {
  const mark = MARKS.notice.find((word) => text.startsWith(`${word} `));

  return mark === undefined ? null : text.slice(mark.length + 1);
}

/** The words a voice message says, as its line holds them after the mark; null for a line that is not one. */
export function spokenWords(said: Marked): string | null {
  const mark = mediaMark(said);

  return mark?.kind === "voice" && mark.start === 0 ? said.text.slice(mark.length).trim() : null;
}
