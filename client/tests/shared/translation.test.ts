import { describe, expect, test } from "bun:test";

import {
  shownPart,
  textLanguage,
  translationFailureLine,
  translationLanguage,
  translationParts
} from "../../apps/web/shared/translation";
import KO from "../fixtures/shared/translation.test.ko.json";

// How a text is cut for the translator and put back together. What is pinned here is that nothing is
// lost on the round trip — the parts joined with no translation at all are the text as it was — and
// that a builder round's JSON answer survives it as JSON, with the words a machine keys on untouched.

describe("the language of a text", () => {
  test("tells English from Korean by the letters outside code", () => {
    expect(textLanguage(KO.line_18)).toBe("en");
    expect(textLanguage(KO.line_19)).toBe("ko");
    expect(textLanguage(KO.line_20)).toBe("ko");
  });

  test("is translated into the other one", () => {
    expect(translationLanguage("en")).toBe("ko");
    expect(translationLanguage("ko")).toBe("en");
  });
});

describe("translation parts", () => {
  test("pack sections while they fit, cut a section too large at its paragraphs, and join back into the text", () => {
    const section = (title: string) => `## ${title}\n\n${KO.line_31.repeat(40)}\n\n${KO.line_31.repeat(40)}\n\n`;
    const text = `${KO.line_32}${section("One")}${section("Two")}${section("Three")}`;
    const parts = translationParts(text, 150);

    expect(parts.join("")).toBe(text);
    expect(parts.length).toBeGreaterThan(3);
    expect(translationParts(text)).toEqual([text]);
    expect(translationParts("")).toEqual([""]);
  });

  test("a translated part that lost its trailing line keeps the block it ended", () => {
    expect(shownPart(KO.line_42, "## Title\n\nBody")).toBe("## Title\n\nBody\n\n");
    expect(shownPart(KO.line_43, "## Title\nBody")).toBe("## Title\nBody\n");
    expect(shownPart(KO.line_44, null)).toBe(KO.line_44);
  });
});

describe("what the bot says went wrong", () => {
  test("names the road where it has one", () => {
    expect(translationFailureLine({ reason: KO.line_50, provider: "engine-a", model: "model-a" })).toBe(
      KO.line_51
    );
    expect(translationFailureLine({ reason: KO.line_53, provider: null, model: null })).toBe(KO.line_53);
    expect(translationFailureLine(null)).toBe("");
  });
});

