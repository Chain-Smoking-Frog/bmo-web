import { Lexer } from "marked";

import { PASSAGE_QUOTE_LIMIT } from "#shared/config";
import { SOURCE_ID_HOLE, SOURCE_NAME_HOLE } from "#shared/quote-source";

import type { ExactMessageId } from "#shared/types";
import type { Translate } from "#shared/wording";

// A passage of a message a person quoted, with the words they put on it (docs/web.md, the room screen's section on
// quoting passages). Several of them go out as one message: the person's own words first, then each passage under a
// line naming the message it came from, its words after it. The line carries the message's id, so the agent reading
// the message knows which of its messages each passage came from, and the console reads the same message back into
// its passages to mark them where they stand.
export interface MessageQuote {
  // The message the passage came from.
  messageId: ExactMessageId;
  // The line naming that message, as the message carries it.
  source: string;
  // The passage as it was chosen.
  text: string;
  // The words put on it; empty where none were.
  note: string;
}

// A passage waiting in the box until the message goes, under a key of its own.
export interface PassageQuote extends MessageQuote {
  key: string;
}

// A message read back into the words typed beside its passages and the passages themselves.
export interface QuotedWords {
  words: string;
  quotes: MessageQuote[];
}

// What reads a line as the source line a send writes, giving the id it names, or null for any other line.
export type SourceReader = (line: string) => ExactMessageId | null;

let made = 0;

// A passage chosen from a message, its words kept to the limit and its source line written by the pack.
export function passageQuote(t: Translate, messageId: ExactMessageId, senderName: string, text: string, note: string): PassageQuote {
  const name = senderName.replace(/\s+/gu, " ").trim();
  const passage = text.trim();

  made += 1;

  return {
    key: `quote-${made}-${messageId}`,
    messageId,
    source: t("room.message.quote_source", { name, id: messageId }),
    text: passage.length > PASSAGE_QUOTE_LIMIT ? `${passage.slice(0, PASSAGE_QUOTE_LIMIT - 1)}…` : passage,
    note: note.trim()
  };
}

// The source line exactly as one of the packs writes it, read off their shapes (`#shared/quote-source`), with any name
// and the id in their places: a line a person typed that only looks like it, a `#12` over a quote, is not one.
export function sourceReader(shapes: readonly string[]): SourceReader {
  const patterns = [...new Set(shapes)]
    .filter((shape) => shape.includes(SOURCE_ID_HOLE))
    .map((shape) => {
      const escaped = shape.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(SOURCE_NAME_HOLE, ".+").replace(SOURCE_ID_HOLE, "(\\d+)");

      return new RegExp(`^${escaped}$`, "u");
    });

  return (line) => {
    const trimmed = line.trim();

    for (const pattern of patterns) {
      const id = pattern.exec(trimmed)?.[1];

      if (id !== undefined) return id;
    }

    return null;
  };
}

// The one message the words and the passages go out as.
export function quotedMessage(words: string, quotes: readonly MessageQuote[]): string {
  const parts = words.trim() === "" ? [] : [words.trim()];

  for (const quote of quotes) {
    const lines = quote.text.split("\n").map((line) => (line.trim() === "" ? ">" : `> ${line}`));
    const block = `${quote.source}\n${lines.join("\n")}`;

    parts.push(quote.note === "" ? block : `${block}\n\n${quote.note}`);
  }

  return parts.join("\n\n");
}

// A message's words read back into its passages, through the markdown reader every message is drawn with: the source
// line a send writes with a quoted block straight under it is a passage, what follows it up to the next such
// line its words, and what stands before the first the words typed beside them. A message holding none reads as null.
export function messageQuotes(text: string, source: SourceReader): QuotedWords | null {
  if (!text.includes("\n>")) return null;

  const tokens = new Lexer({ gfm: true }).lex(text);
  const quotes: MessageQuote[] = [];
  let words = "";

  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    const next = tokens[at + 1];
    const id = token.type === "paragraph" && next?.type === "blockquote" ? sourceId(token.raw, source) : null;

    if (id !== null && next?.type === "blockquote") {
      quotes.push({ messageId: id, source: token.raw.trim(), text: (next as { text: string }).text.trim(), note: "" });
      at += 1;
    } else if (quotes.length === 0) {
      words += token.raw;
    } else {
      quotes[quotes.length - 1]!.note += token.raw;
    }
  }

  if (quotes.length === 0) return null;

  return { words: words.trim(), quotes: quotes.map((quote) => ({ ...quote, note: quote.note.trim() })) };
}

// The id a line names where it is one line standing straight over a quoted block.
function sourceId(raw: string, source: SourceReader): ExactMessageId | null {
  const line = raw.replace(/\n$/u, "");

  if (line.includes("\n") || !raw.endsWith("\n")) return null;

  return source(line);
}

// The message's words with one of its passages given new words, or taken out where `note` is null.
export function rewrittenQuote(quoted: QuotedWords, at: number, note: string | null): string {
  const quotes = note === null ? quoted.quotes.filter((_, place) => place !== at) : quoted.quotes.map((quote, place) => (place === at ? { ...quote, note: note.trim() } : quote));

  return quotedMessage(quoted.words, quotes);
}
