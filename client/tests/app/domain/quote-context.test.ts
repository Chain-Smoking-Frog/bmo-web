import { describe, expect, test } from "bun:test";

import { quoteSnippet } from "../../../apps/web/app/domain/quote-context";
import { QUOTE_SNIPPET_CONTEXT } from "../../../apps/web/shared/config";

describe("a passage found in the text of its message", () => {
  test("finds the quoted part with the markdown in the original taken out", () => {
    const original = "The **power band** becomes very narrow.";

    expect(quoteSnippet(original, "power band becomes")).toEqual({ prefix: "The ", match: "power band becomes", suffix: " very narrow." });
  });

  test("cuts the words before and after a long original on both sides with an ellipsis", () => {
    const before = "a".repeat(QUOTE_SNIPPET_CONTEXT + 10);
    const after = "b".repeat(QUOTE_SNIPPET_CONTEXT + 10);
    const found = quoteSnippet(`${before} middle ${after}`, "middle");

    expect(found?.prefix).toBe(`…${"a".repeat(QUOTE_SNIPPET_CONTEXT - 1)} `);
    expect(found?.match).toBe("middle");
    expect(found?.suffix).toBe(` ${"b".repeat(QUOTE_SNIPPET_CONTEXT - 1)}…`);
  });

  test("leaves a short original whole with no ellipsis", () => {
    expect(quoteSnippet("one two three", "two")).toEqual({ prefix: "one ", match: "two", suffix: " three" });
  });

  test("finds a passage across line breaks and runs of spaces in the original", () => {
    expect(quoteSnippet("first line\n\nsecond   line\nthird", "second line third")).toEqual({
      prefix: "first line ",
      match: "second line third",
      suffix: ""
    });
  });

  test("returns null where the passage is not in the original", () => {
    expect(quoteSnippet("words of one kind", "other words")).toBeNull();
    expect(quoteSnippet("words", "   ")).toBeNull();
  });
});
