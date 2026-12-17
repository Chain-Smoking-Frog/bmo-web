import { Lexer } from "marked";

import { PASSAGE_QUOTE_LIMIT, SOURCE_PHRASE_LIMIT } from "#shared/config";
import { SOURCE_ID_HOLE, SOURCE_NAME_HOLE, SOURCE_PHRASE_HOLE } from "#shared/quote-source";

import type { ExactMessageId, Quote } from "#shared/types";
import type { Translate } from "#shared/wording";

// A passage of a message a person quoted, with the words they put on it (docs/web.md, the room screen's section on
// quoting passages). Several of them go out as one message: the person's own words first, then each message named
// once with its passages under it, their words after each. The line carries the message's id, so the agent reading
// the message knows which of its messages each passage came from, and the console reads the same message back into
// its passages to mark them where they stand.
export interface MessageQuote extends Quote {
  // What of the message the quote is: the passage chosen from it.
  scope: "passage";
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

// What a source line names: the message by its id, and by the sender and the phrase where the line's shape carries
// them, as the shape a send writes now does and the one it wrote before does not.
export interface SourceRead {
  messageId: ExactMessageId;
  senderName: string;
  phrase: string | null;
}

// What reads a line as the source line a send writes, or null for any other line.
export type SourceReader = (line: string) => SourceRead | null;

let made = 0;

// What a message said in plain words: the markdown marks taken out and every run of spaces and line breaks folded to
// one space, so a passage is found in it whatever marks and line breaks the two were written with.
export function plainSaid(said: string): string {
  return said.replace(/[*_~`[\]|]/gu, "").replace(/\s+/gu, " ").trim();
}

// What a source line names a message by: the first line of what it said with its spaces folded and the markdown
// marks taken out, so the line reads as plain words, cut to the limit; empty where nothing of the words is left.
export function sourcePhrase(said: string): string {
  const line = said.split("\n").find((one) => one.trim() !== "") ?? "";
  const phrase = plainSaid(line);
  const letters = [...phrase];

  return letters.length > SOURCE_PHRASE_LIMIT ? `${letters.slice(0, SOURCE_PHRASE_LIMIT - 1).join("")}…` : phrase;
}

// A passage chosen from a message, its words kept to the limit and its source line written by the pack. `said` is
// what the message said as a quote of it reads, which the source line names it by.
export function passageQuote(t: Translate, messageId: ExactMessageId, senderName: string, said: string, text: string, note: string): PassageQuote {
  const name = senderName.replace(/\s+/gu, " ").trim();
  const phrase = sourcePhrase(said);
  const passage = text.trim();

  made += 1;

  return {
    key: `quote-${made}-${messageId}`,
    messageId,
    scope: "passage",
    senderName: name,
    // A message with nothing to name it by is named by its id alone, as the line a send wrote before did.
    source: phrase === "" ? t("room.message.quote_source_numbered", { name, id: messageId }) : t("room.message.quote_source", { name, phrase, id: messageId }),
    ...(phrase === "" ? {} : { sourcePhrase: phrase }),
    text: passage.length > PASSAGE_QUOTE_LIMIT ? `${passage.slice(0, PASSAGE_QUOTE_LIMIT - 1)}…` : passage,
    note: note.trim()
  };
}

// The source line exactly as one of the packs writes it, read off their shapes (`#shared/quote-source`), with any name,
// phrase and the id in their places: a line a person typed that only looks like it, a `#12` over a quote, is not one.
export function sourceReader(shapes: readonly string[]): SourceReader {
  const holes = new Map<string, { place: string; pattern: string }>([
    [SOURCE_NAME_HOLE, { place: "name", pattern: "(.+?)" }],
    [SOURCE_PHRASE_HOLE, { place: "phrase", pattern: "(.+)" }],
    [SOURCE_ID_HOLE, { place: "id", pattern: "(-?\\d+)" }]
  ]);
  const patterns = [...new Set(shapes)]
    .filter((shape) => shape.includes(SOURCE_ID_HOLE))
    .map((shape) => {
      const places: string[] = [];
      const source = shape
        .split(/([\u0001-\u0003])/u)
        .map((part) => {
          const hole = holes.get(part);

          if (hole === undefined) return part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

          places.push(hole.place);

          return hole.pattern;
        })
        .join("");

      return { expression: new RegExp(`^${source}$`, "u"), places };
    });

  return (line) => {
    const trimmed = line.trim();

    for (const { expression, places } of patterns) {
      const found = expression.exec(trimmed);

      if (found === null) continue;

      const at = (place: string): string | undefined => (places.includes(place) ? found[places.indexOf(place) + 1] : undefined);

      return { messageId: at("id")!, senderName: at("name") ?? "", phrase: at("phrase") ?? null };
    }

    return null;
  };
}

// The one message the words and the passages go out as: the typed words first, then each message named once with the
// passages chosen from it under it in the order they were chosen, each as a markdown quote with its words after it.
export function quotedMessage(words: string, quotes: readonly MessageQuote[]): string {
  const parts = words.trim() === "" ? [] : [words.trim()];
  // One line names a message however many passages came from it, so a reader sees each source once.
  const sourced = new Map<ExactMessageId, MessageQuote[]>();

  for (const quote of quotes) {
    const held = sourced.get(quote.messageId);

    if (held === undefined) sourced.set(quote.messageId, [quote]);
    else held.push(quote);
  }

  for (const held of sourced.values()) {
    // The first passage stands straight under its source line, which is how a reader knows what names it; the rest
    // stand under it as their own quoted blocks.
    held.forEach((quote, at) => {
      const lines = quote.text.split("\n").map((line) => (line.trim() === "" ? ">" : `> ${line}`));
      const block = at === 0 ? `${quote.source}\n${lines.join("\n")}` : lines.join("\n");

      parts.push(quote.note === "" ? block : `${block}\n\n${quote.note}`);
    });
  }

  return parts.join("\n\n");
}

// A message's words read back into its passages, through the markdown reader every message is drawn with: a line
// naming a message, with a quoted block straight under it, opens that message's passages, and every quoted block
// standing on its own under it — parted from what went before by a blank line, which is how a send sets each
// passage — is another passage of that message until another line names a new one. What stands before the first
// passage is the words typed beside them, and what follows a passage is the words put on it, a `>` line run into
// those words among them: it quotes nothing, since the words put on a passage are the person's own. Both the shape
// a send writes now, with a source named once for all its passages, and the one it wrote before, with a source over
// every passage, read alike. A message holding none reads as null.
export function messageQuotes(text: string, source: SourceReader): QuotedWords | null {
  if (!text.includes("\n>")) return null;

  const tokens = new Lexer({ gfm: true }).lex(text);
  const quotes: MessageQuote[] = [];
  let words = "";
  // The message the quoted blocks under it belong to, until a line names another.
  let named: (SourceRead & { source: string }) | null = null;

  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    const next = tokens[at + 1];

    if (token.type === "paragraph" && next?.type === "blockquote") {
      const read = sourceRead(token.raw, source);

      if (read !== null) {
        named = { ...read, source: token.raw.trim() };
        quotes.push(readPassage(named, (next as { text: string }).text));
        at += 1;
        continue;
      }
    }

    // A block that stands on its own under a passage, parted from it by a blank line, is the next passage the send
    // wrote; a `>` line running on from the words after a passage is one of those words.
    if (token.type === "blockquote" && named !== null && tokens[at - 1]?.type === "space") {
      quotes.push(readPassage(named, (token as { text: string }).text));
      continue;
    }

    if (quotes.length === 0) words += token.raw;
    else quotes[quotes.length - 1]!.note += token.raw;
  }

  if (quotes.length === 0) return null;

  return { words: words.trim(), quotes: quotes.map((quote) => ({ ...quote, note: quote.note.trim() })) };
}

// What a line names where it is one line standing straight over a quoted block.
function sourceRead(raw: string, source: SourceReader): SourceRead | null {
  const line = raw.replace(/\n+$/u, "");

  return line.includes("\n") ? null : source(line);
}

// A passage of the message a source line names, as the line gave its sender and its phrase.
function readPassage(named: SourceRead & { source: string }, text: string): MessageQuote {
  return {
    messageId: named.messageId,
    scope: "passage",
    senderName: named.senderName,
    source: named.source,
    ...(named.phrase === null ? {} : { sourcePhrase: named.phrase }),
    text: text.trim(),
    note: ""
  };
}

// The message's words with one of its passages given new words, or taken out where `note` is null.
export function rewrittenQuote(quoted: QuotedWords, at: number, note: string | null): string {
  const quotes = note === null ? quoted.quotes.filter((_, place) => place !== at) : quoted.quotes.map((quote, place) => (place === at ? { ...quote, note: note.trim() } : quote));

  return quotedMessage(quoted.words, quotes);
}
