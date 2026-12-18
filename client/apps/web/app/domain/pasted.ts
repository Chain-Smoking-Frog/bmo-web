import { PASTE_ENTRY_CHARS } from "#shared/config";

import type { Translate } from "#shared/wording";

// A long paste held beside the prompt until it is sent. It is text handed over, not a file: a
// room's session reads a file only by its name, so the words go as words. In the box it stands as
// its mark, where the caret was when it was pasted, and the send puts the words back in that place
// as a fenced block.
export interface PastedText {
  key: string;
  text: string;
  mark: string;
}

// How much of a paste's first line its entry shows.
const HEAD_CHARS = 40;

// Whether a paste is long enough to stand as a mark instead of spilling into the box.
export function isPasteEntry(text: string): boolean {
  return text.length >= PASTE_ENTRY_CHARS;
}

// A new paste, numbered with the lowest number no paste held beside the same box carries — a paste
// whose mark was deleted still holds its number until the message goes, so an undo that puts the
// mark back finds its own words.
export function pastedOf(text: string, held: readonly PastedText[] = []): PastedText {
  const taken = new Set(held.map((entry) => entry.key));
  let number = 1;

  while (taken.has(`paste${number}`)) {
    number += 1;
  }

  // The mark is a token no one types, so it is found again by what it is and never by what it says.
  return { key: `paste${number}`, text, mark: `\uE000paste${number}\uE001` };
}

// What an entry says about its paste: the head of its first line with words in it, and how long the
// whole is, in the way this console writes a count.
export function pastedLabel(t: Translate, pasted: PastedText): { head: string; size: string } {
  const line = pasted.text.split("\n").map((part) => part.trim()).find((part) => part !== "") ?? "";
  const head = line.length > HEAD_CHARS ? `${line.slice(0, HEAD_CHARS)}…` : line;

  return {
    head,
    size: t("room.label.paste_size", { n: pasted.text.length.toLocaleString("ko-KR") })
  };
}

// The pastes whose mark still stands in the box. One whose mark was deleted is out of the message,
// and comes back with the mark if an undo puts it back.
export function standingPastes(typed: string, pasted: readonly PastedText[]): PastedText[] {
  return pasted.filter((entry) => typed.includes(entry.mark));
}

// The box with one paste's mark taken out, which is what removing its entry does.
export function withoutMark(typed: string, entry: PastedText): string {
  return typed.split(entry.mark).join("");
}

// The fenced block a paste travels as: a line of backticks one longer than the longest run in the
// paste (three at least) and `paste`, the words, and the same line of backticks.
function fencedBlock(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));

  return `${fence}paste\n${text}\n${fence}`;
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// The one message a press of send makes of the box: every mark replaced by the paste as a fenced block,
// in the place it stands, set on lines of its own. A mark with no paste behind it is left as the text it is.
export function composedText(typed: string, pasted: readonly PastedText[]): string {
  if (pasted.length === 0) {
    return typed.trim();
  }

  const marks = new Map(pasted.map((entry) => [entry.mark, entry]));
  const pattern = new RegExp([...marks.keys()].map(escaped).join("|"), "g");
  let text = "";
  let from = 0;

  for (const found of typed.matchAll(pattern)) {
    const entry = marks.get(found[0]);
    const end = found.index + found[0].length;

    text += typed.slice(from, found.index);

    if (text !== "" && !text.endsWith("\n")) {
      text += "\n";
    }

    text += fencedBlock(entry?.text ?? "");

    if (end < typed.length && typed[end] !== "\n") {
      text += "\n";
    }

    from = end;
  }

  return (text + typed.slice(from)).trim();
}

interface Span {
  offset: number;
  length: number;
}

export type PasteSegment<F extends Span, E extends Span> =
  | { kind: "words"; text: string; formats: F[]; expressions: E[] }
  | { kind: "paste"; text: string };

// A text cut into its words and its fenced pastes. An opening fence line (backticks and `paste`) pairs with the
// first later line identical to it; a fence with no such line stays words. The line break the send put between
// words and a fence is not part of either. Formats and expressions move onto the word segment they lie in; one that
// crosses a boundary, or lies in a paste, is dropped.
export function pasteSegments<F extends Span, E extends Span>(
  text: string,
  formats: readonly F[] = [],
  expressions: readonly E[] = []
): PasteSegment<F, E>[] {
  const lines: { at: number; text: string }[] = [];
  let at = 0;

  for (const line of text.split("\n")) {
    lines.push({ at, text: line });
    at += line.length + 1;
  }

  const words = (from: number, to: number): PasteSegment<F, E>[] => {
    if (to <= from) {
      return [];
    }

    const inside = <T extends Span>(spans: readonly T[]): T[] =>
      spans.filter((span) => span.offset >= from && span.offset + span.length <= to).map((span) => ({ ...span, offset: span.offset - from }));

    return [{ kind: "words", text: text.slice(from, to), formats: inside(formats), expressions: inside(expressions) }];
  };

  const segments: PasteSegment<F, E>[] = [];
  let wordsFrom = 0;
  let line = 0;

  while (line < lines.length) {
    const open = /^(`{3,})paste$/.exec(lines[line]?.text ?? "");
    const close = open === null ? -1 : lines.findIndex((one, index) => index > line && one.text === open[1]);

    if (open === null || close === -1) {
      line += 1;
      continue;
    }

    const opening = lines[line] as { at: number; text: string };
    const closing = lines[close] as { at: number; text: string };
    const start = opening.at + opening.text.length + 1;

    segments.push(...words(wordsFrom, Math.max(wordsFrom, opening.at - 1)));
    segments.push({ kind: "paste", text: text.slice(start, Math.max(start, closing.at - 1)) });

    wordsFrom = Math.min(text.length, closing.at + closing.text.length + 1);
    line = close + 1;
  }

  return [...segments, ...words(wordsFrom, text.length)];
}

// A paste as stored with the draft: anything else read back is dropped.
export function readPasted(raw: unknown): PastedText[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter(
    (entry): entry is PastedText =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as PastedText).key === "string" &&
      typeof (entry as PastedText).text === "string" &&
      typeof (entry as PastedText).mark === "string"
  );
}
