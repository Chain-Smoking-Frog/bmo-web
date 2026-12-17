import { describe, expect, test } from "bun:test";

import { messageQuotes as readQuotes, passageQuote, quotedMessage, rewrittenQuote, sourcePhrase, sourceReader } from "../../../apps/web/app/domain/passage-quotes";
import { PASSAGE_QUOTE_LIMIT, SOURCE_PHRASE_LIMIT } from "../../../apps/web/shared/config";
import { CONSOLE_LANGUAGES } from "../../../apps/web/shared/languages";
import { sourceShapes } from "../../../apps/web/shared/quote-source";
import { wordingIn } from "../../../apps/web/shared/wording";

// A pack that names the message the way the real one does: the speaker, a phrase of it and its id after a `#`, and
// the speaker and the id alone in the shape written before the phrase was named.
const t = (key: string, params?: Record<string, unknown>) =>
  key === "room.message.quote_source_numbered"
    ? `from ${String(params?.name)} message #${String(params?.id)}`
    : `from ${String(params?.name)} message "${String(params?.phrase)}" #${String(params?.id)}`;
const messageQuotes = (text: string) => readQuotes(text, sourceReader(sourceShapes(t)));
// What the quoted message said: its first line names it, and the rest stays out of the line.
const SAID = "**Power** band, _narrow_\nsecond line";
const named = (name: string, id: string) => `from ${name} message "Power band, narrow" #${id}`;

describe("passages quoted from a room's messages", () => {
  test("go out as one message naming each passage's own message, and read back as they went", () => {
    const first = passageQuote(t, "123", "agent-a", SAID, " The power band narrows.\nRevs climb fast. ", "How to widen it?");
    const second = passageQuote(t, "9007199254740993", "agent-a", SAID, "- engine life is short", "");
    const text = quotedMessage("Two questions", [first, second]);

    expect(text).toBe(
      [
        "Two questions",
        "",
        named("agent-a", "123"),
        "> The power band narrows.",
        "> Revs climb fast.",
        "",
        "How to widen it?",
        "",
        named("agent-a", "9007199254740993"),
        "> - engine life is short"
      ].join("\n")
    );
    expect(messageQuotes(text)).toEqual({
      words: "Two questions",
      quotes: [
        { messageId: "123", scope: "passage", senderName: "agent-a", sourcePhrase: "Power band, narrow", source: named("agent-a", "123"), text: "The power band narrows.\nRevs climb fast.", note: "How to widen it?" },
        { messageId: "9007199254740993", scope: "passage", senderName: "agent-a", sourcePhrase: "Power band, narrow", source: named("agent-a", "9007199254740993"), text: "- engine life is short", note: "" }
      ]
    });
  });

  test("read back a passage of a message whose id is negative, as a console room numbers them, the id kept exact", () => {
    const text = quotedMessage("Again?", [passageQuote(t, "-998980998", "agent-a", SAID, "posted again", "when?")]);

    expect(messageQuotes(text)).toEqual({
      words: "Again?",
      quotes: [{ messageId: "-998980998", scope: "passage", senderName: "agent-a", sourcePhrase: "Power band, narrow", source: named("agent-a", "-998980998"), text: "posted again", note: "when?" }]
    });
  });

  test("name one message once however many passages came from it, and read each back to it", () => {
    const one = passageQuote(t, "5", "agent-a", SAID, "first chosen", "on the first");
    const other = passageQuote(t, "6", "agent-b", SAID, "elsewhere", "");
    const again = passageQuote(t, "5", "agent-a", SAID, "chosen later", "on the last");
    const text = quotedMessage("Both", [one, other, again]);

    expect(text).toBe(
      [
        "Both",
        "",
        named("agent-a", "5"),
        "> first chosen",
        "",
        "on the first",
        "",
        "> chosen later",
        "",
        "on the last",
        "",
        named("agent-b", "6"),
        "> elsewhere"
      ].join("\n")
    );
    expect(messageQuotes(text)?.quotes.map((quote) => [quote.messageId, quote.text, quote.note])).toEqual([
      ["5", "first chosen", "on the first"],
      ["5", "chosen later", "on the last"],
      ["6", "elsewhere", ""]
    ]);
  });

  test("read a message written before a source was named once, with a source over every passage", () => {
    const old = [named("agent-a", "8"), "> first", "", "one", "", named("agent-a", "8"), "> second"].join("\n");

    expect(messageQuotes(old)?.quotes.map((quote) => [quote.messageId, quote.text, quote.note])).toEqual([
      ["8", "first", "one"],
      ["8", "second", ""]
    ]);
  });

  test("read a message whose source names only the id, as a send wrote before it named a phrase", () => {
    const old = ["from agent-a message #8", "> first", "", "one", "", "from agent-a message #8", "> second"].join("\n");
    const read = messageQuotes(old);

    expect(read?.quotes.map((quote) => [quote.messageId, quote.senderName, quote.text, quote.note])).toEqual([
      ["8", "agent-a", "first", "one"],
      ["8", "agent-a", "second", ""]
    ]);
    expect(read?.quotes.some((quote) => "sourcePhrase" in quote)).toBe(false);
  });

  test("name a message by its id alone where nothing of its words is left to name it by", () => {
    const quote = passageQuote(t, "9", "agent-a", "**\n`|`", "part", "");

    expect(quote.source).toBe("from agent-a message #9");
    expect("sourcePhrase" in quote).toBe(false);
    expect(messageQuotes(quotedMessage("", [quote]))?.quotes[0]?.messageId).toBe("9");
  });

  test("take a phrase from the first line of what was said, its marks off, spaces folded and cut to the limit", () => {
    expect(sourcePhrase("\n  **Bold**   _and_ ~~a~~ `b` [c](d) | e\nsecond line")).toBe("Bold and a b c(d) e");
    expect(sourcePhrase("short words")).toBe("short words");
    expect(sourcePhrase("***")).toBe("");

    const long = sourcePhrase("w".repeat(SOURCE_PHRASE_LIMIT + 10));

    expect([...long].length).toBe(SOURCE_PHRASE_LIMIT);
    expect(long.endsWith("…")).toBe(true);
    expect(sourcePhrase("w".repeat(SOURCE_PHRASE_LIMIT))).toBe("w".repeat(SOURCE_PHRASE_LIMIT));
  });

  test("keep a blank line inside a passage and words in several blocks after it", () => {
    const quote = passageQuote(t, "7", "agent-b", SAID, "one\n\ntwo", "first\n\n- a list\n- of points");
    const read = messageQuotes(quotedMessage("", [quote]));

    expect(read?.words).toBe("");
    expect(read?.quotes[0]?.text).toBe("one\n\ntwo");
    expect(read?.quotes[0]?.note).toBe("first\n\n- a list\n- of points");
  });

  test("keep a `>` line run into the words put on a passage as those words, not as another passage", () => {
    const quote = passageQuote(t, "5", "agent-a", SAID, "the chosen part", "I read it as\n> a line of my own\nand so on");
    const read = messageQuotes(quotedMessage("", [quote]))!;

    expect(read.words).toBe("");
    expect(read.quotes.length).toBe(1);
    expect(read.quotes[0]!.text).toBe("the chosen part");
    expect(read.quotes[0]!.note).toBe("I read it as\n> a line of my own\nand so on");

    // Changing those words keeps the person's own line out of the quoted blocks it is not made of.
    const rewritten = messageQuotes(rewrittenQuote(read, 0, "changed"))!;

    expect(rewritten.quotes.length).toBe(1);
    expect(rewritten.quotes[0]!.text).toBe("the chosen part");
    expect(rewritten.quotes[0]!.note).toBe("changed");
  });

  test("read the next passage of a source past a `>` line standing in the words on the first", () => {
    const first = passageQuote(t, "5", "agent-a", SAID, "first chosen", "mine\n> my own line");
    const other = passageQuote(t, "5", "agent-a", SAID, "chosen later", "");
    const read = messageQuotes(quotedMessage("", [first, other]))!;

    expect(read.quotes.map((one) => [one.messageId, one.text, one.note])).toEqual([
      ["5", "first chosen", "mine\n> my own line"],
      ["5", "chosen later", ""]
    ]);
  });

  test("read nothing out of words that only quote, with no line naming a message over the quote", () => {
    expect(messageQuotes("plain words")).toBeNull();
    expect(messageQuotes("as said\n\n> a quote\n\nmy answer")).toBeNull();
    expect(messageQuotes("see #12\n\n> a quote")).toBeNull();
    expect(messageQuotes("see #12\n> a quote")).toBeNull();
    expect(messageQuotes("as I said, from agent-a message #12\n> a quote")).toBeNull();
    expect(messageQuotes("from agent-a message #12 and more\n> a quote")).toBeNull();
    expect(messageQuotes('as I said, from agent-a message "words" #12\n> a quote')).toBeNull();
  });

  test("cut a passage past the limit", () => {
    const quote = passageQuote(t, "1", "agent-a", SAID, "x".repeat(PASSAGE_QUOTE_LIMIT + 50), "");

    expect(quote.text.length).toBe(PASSAGE_QUOTE_LIMIT);
    expect(quote.text.endsWith("…")).toBe(true);
  });

  test("rewrite one passage's words, or take the passage out, leaving the rest as it went", () => {
    const text = quotedMessage("words", [passageQuote(t, "1", "agent-a", SAID, "alpha", "note a"), passageQuote(t, "2", "agent-a", SAID, "beta", "note b")]);
    const read = messageQuotes(text)!;

    expect(messageQuotes(rewrittenQuote(read, 1, " changed "))?.quotes.map((one) => one.note)).toEqual(["note a", "changed"]);

    const without = messageQuotes(rewrittenQuote(read, 0, null));

    expect(without?.words).toBe("words");
    expect(without?.quotes.map((one) => one.text)).toEqual(["beta"]);
    expect(rewrittenQuote(messageQuotes(quotedMessage("", [passageQuote(t, "3", "agent-a", SAID, "gamma", "")]))!, 0, null)).toBe("");
  });

  test("read back a passage whose source line another language's pack wrote, by the shapes of every pack", () => {
    const every = sourceReader(CONSOLE_LANGUAGES.flatMap((language) => sourceShapes(wordingIn(language))));
    const own = sourceReader(sourceShapes(wordingIn("ko")));

    for (const language of CONSOLE_LANGUAGES) {
      const text = quotedMessage("words", [passageQuote(wordingIn(language), "77", "agent-a", SAID, "a passage", "a note")]);
      const read = readQuotes(text, every);

      expect(read?.quotes.map((one) => [one.messageId, one.senderName, one.sourcePhrase, one.text, one.note])).toEqual([["77", "agent-a", "Power band, narrow", "a passage", "a note"]]);
      expect(readQuotes(text, own) === null).toBe(language !== "ko");
    }

    expect(readQuotes("as said, see #77\n> a passage", every)).toBeNull();
  });
});
