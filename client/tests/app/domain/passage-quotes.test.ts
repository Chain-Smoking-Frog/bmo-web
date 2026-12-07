import { describe, expect, test } from "bun:test";

import { messageQuotes as readQuotes, passageQuote, quotedMessage, rewrittenQuote, sourceReader } from "../../../apps/web/app/domain/passage-quotes";
import { PASSAGE_QUOTE_LIMIT } from "../../../apps/web/shared/config";
import { CONSOLE_LANGUAGES } from "../../../apps/web/shared/languages";
import { sourceShape } from "../../../apps/web/shared/quote-source";
import { wordingIn } from "../../../apps/web/shared/wording";

// A pack that names the message the way the real one does: the speaker and the message's id after a `#`.
const t = (_key: string, named?: Record<string, unknown>) => `from ${String(named?.name)} message #${String(named?.id)}`;
const messageQuotes = (text: string) => readQuotes(text, sourceReader([sourceShape(t)]));

describe("passages quoted from a room's messages", () => {
  test("go out as one message naming each passage's own message, and read back as they went", () => {
    const first = passageQuote(t, "123", "agent-a", " The power band narrows.\nRevs climb fast. ", "How to widen it?");
    const second = passageQuote(t, "9007199254740993", "agent-a", "- engine life is short", "");
    const text = quotedMessage("Two questions", [first, second]);

    expect(text).toBe(
      [
        "Two questions",
        "",
        "from agent-a message #123",
        "> The power band narrows.",
        "> Revs climb fast.",
        "",
        "How to widen it?",
        "",
        "from agent-a message #9007199254740993",
        "> - engine life is short"
      ].join("\n")
    );
    expect(messageQuotes(text)).toEqual({
      words: "Two questions",
      quotes: [
        { messageId: "123", source: "from agent-a message #123", text: "The power band narrows.\nRevs climb fast.", note: "How to widen it?" },
        { messageId: "9007199254740993", source: "from agent-a message #9007199254740993", text: "- engine life is short", note: "" }
      ]
    });
  });

  test("keep a blank line inside a passage and words in several blocks after it", () => {
    const quote = passageQuote(t, "7", "agent-b", "one\n\ntwo", "first\n\n- a list\n- of points");
    const read = messageQuotes(quotedMessage("", [quote]));

    expect(read?.words).toBe("");
    expect(read?.quotes[0]?.text).toBe("one\n\ntwo");
    expect(read?.quotes[0]?.note).toBe("first\n\n- a list\n- of points");
  });

  test("read nothing out of words that only quote, with no line naming a message over the quote", () => {
    expect(messageQuotes("plain words")).toBeNull();
    expect(messageQuotes("as said\n\n> a quote\n\nmy answer")).toBeNull();
    expect(messageQuotes("see #12\n\n> a quote")).toBeNull();
    expect(messageQuotes("see #12\n> a quote")).toBeNull();
    expect(messageQuotes("as I said, from agent-a message #12\n> a quote")).toBeNull();
    expect(messageQuotes("from agent-a message #12 and more\n> a quote")).toBeNull();
  });

  test("cut a passage past the limit", () => {
    const quote = passageQuote(t, "1", "agent-a", "x".repeat(PASSAGE_QUOTE_LIMIT + 50), "");

    expect(quote.text.length).toBe(PASSAGE_QUOTE_LIMIT);
    expect(quote.text.endsWith("…")).toBe(true);
  });

  test("rewrite one passage's words, or take the passage out, leaving the rest as it went", () => {
    const text = quotedMessage("words", [passageQuote(t, "1", "agent-a", "alpha", "note a"), passageQuote(t, "2", "agent-a", "beta", "note b")]);
    const read = messageQuotes(text)!;

    expect(messageQuotes(rewrittenQuote(read, 1, " changed "))?.quotes.map((one) => one.note)).toEqual(["note a", "changed"]);

    const without = messageQuotes(rewrittenQuote(read, 0, null));

    expect(without?.words).toBe("words");
    expect(without?.quotes.map((one) => one.text)).toEqual(["beta"]);
    expect(rewrittenQuote(messageQuotes(quotedMessage("", [passageQuote(t, "3", "agent-a", "gamma", "")]))!, 0, null)).toBe("");
  });

  test("read back a passage whose source line another language's pack wrote, by the shapes of every pack", () => {
    const every = sourceReader(CONSOLE_LANGUAGES.map((language) => sourceShape(wordingIn(language))));
    const own = sourceReader([sourceShape(wordingIn("ko"))]);

    for (const language of CONSOLE_LANGUAGES) {
      const text = quotedMessage("words", [passageQuote(wordingIn(language), "77", "agent-a", "a passage", "a note")]);
      const read = readQuotes(text, every);

      expect(read?.quotes.map((one) => [one.messageId, one.text, one.note])).toEqual([["77", "a passage", "a note"]]);
      expect(readQuotes(text, own) === null).toBe(language !== "ko");
    }

    expect(readQuotes("as said, see #77\n> a passage", every)).toBeNull();
  });
});
