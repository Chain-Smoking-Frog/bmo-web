import { describe, expect, test } from "bun:test";

import { itemNumberParts, linkParts, messageLinks, previewLinks } from "../../apps/web/shared/links";
import KO from "../fixtures/shared/links.test.ko.json";

describe("the addresses in a message", () => {
  test("an address runs to the next space and leaves the sentence's punctuation behind", () => {
    expect(linkParts(KO.line_7)).toEqual([
      { text: KO.line_8, href: null },
      { text: "https://a.example/x?y=1", href: "https://a.example/x?y=1" },
      { text: KO.line_10, href: null },
      { text: "https://b.example/p_(q)", href: "https://b.example/p_(q)" },
      { text: KO.line_12, href: null }
    ]);
  });

  test("a markdown link's address is the pressable part and the preview's, with nothing after its parentheses", () => {
    const text = KO.line_17;

    expect(linkParts(text)).toEqual([
      { text: KO.line_20, href: null },
      { text: "https://bmo.example.com/bmo/archive/83", href: "https://bmo.example.com/bmo/archive/83" },
      { text: KO.line_22, href: null }
    ]);
    expect(messageLinks(text)).toEqual(["https://bmo.example.com/bmo/archive/83"]);
  });

  test("words with no address are one plain run, and a scheme alone is no address", () => {
    expect(linkParts(KO.line_28)).toEqual([{ text: KO.line_28, href: null }]);
    expect(linkParts(KO.line_29)).toEqual([{ text: KO.line_29, href: null }]);
    expect(linkParts("")).toEqual([]);
  });

  test("the previews take each address once, in order, up to the limit", () => {
    const text = "https://a.example https://b.example https://a.example https://c.example https://d.example";

    expect(messageLinks(text)).toEqual(["https://a.example", "https://b.example", "https://c.example"]);
    expect(messageLinks(text, 1)).toEqual(["https://a.example"]);
    expect(messageLinks(KO.line_38)).toEqual([]);
  });

  test("an address inside code gets no preview, and one in the words around it keeps its own", () => {
    const text = [
      KO.line_43,
      "",
      "```shell",
      'curl -s "https://code.example/api?x=1"',
      "```",
      "",
      KO.line_49,
      "",
      KO.line_51,
      "| --- | --- |",
      KO.line_53,
      KO.line_54
    ].join("\n");

    expect(messageLinks(text)).toEqual(["https://words.example/docs_(a)", "https://linked.example/p", "https://cell-words.example"]);
    expect(messageLinks(KO.line_58)).toEqual(["https://a.example"]);
  });
});

describe("the addresses that stand a preview card", () => {
  const BASE = "https://console.example";

  test("a secret request's address is left out, and another address keeps its card", () => {
    const text = `${BASE}/rooms/44?secret=foo&kind=api-key https://other.example/page`;

    expect(previewLinks(text, [BASE])).toEqual(["https://other.example/page"]);
  });

  test("an address carrying a secret request under no console address keeps its card", () => {
    expect(previewLinks("https://other.example/page?secret=foo", [BASE])).toEqual(["https://other.example/page?secret=foo"]);
  });

  test("a console address carrying no secret request keeps its card", () => {
    expect(previewLinks(`${BASE}/rooms/44`, [BASE])).toEqual([`${BASE}/rooms/44`]);
  });

  test("a message carrying no secret request is read as messageLinks reads it", () => {
    expect(previewLinks("https://a.example https://b.example", [BASE])).toEqual(["https://a.example", "https://b.example"]);
  });

  test("the limit counts the cards that stand, so it is applied after the filtering", () => {
    const text = `${BASE}/r?secret=x https://a.example https://b.example https://c.example`;

    expect(previewLinks(text, [BASE])).toEqual(["https://a.example", "https://b.example", "https://c.example"]);
  });
});

describe("the item numbers in a message", () => {
  const items = (text: string): (number | null)[] => itemNumberParts(text).flatMap((part) => (part.item === null ? [] : [part.item]));

  test("Job#<number> names an item, apart from the words around it", () => {
    expect(itemNumberParts("see Job#4984 and (Job#12).")).toEqual([
      { text: "see ", item: null },
      { text: "Job#4984", item: 4984 },
      { text: " and (", item: null },
      { text: "Job#12", item: 12 },
      { text: ").", item: null }
    ]);
  });

  test("Korean may follow the number directly", () => {
    expect(itemNumberParts(KO.item_particle)[0]).toEqual({ text: "Job#4984", item: 4984 });
  });

  test("a bare number, another spelling, a joined Job# or no whole positive number names none", () => {
    const bare = ["#12", "# 12", "&#39;", "job#12", "JOB#12", "Job #12", "Job# 12"];
    const joined = ["XJob#12", "&Job#12", "#Job#12", "Job#12abc", "Job#12_", "Job#word", "Job#0", "Job#012", KO.item_joined];

    for (const text of [...bare, ...joined]) {
      expect(items(text)).toEqual([]);
    }
  });
});
