import { describe, expect, test } from "bun:test";

import { offsetAt, positionAt, wordsDoc, wordsText } from "../../../apps/web/app/domain/composer-words";
import { pastedOf } from "../../../apps/web/app/domain/pasted";

describe("the box's words as the editor's document", () => {
  const entry = pastedOf("a long paste");

  test("a held paste's mark becomes a node and any other token stays text", () => {
    const stray = "\uE000paste9\uE001";
    const doc = wordsDoc(`one ${entry.mark} two\n\n${stray}`, [entry]);

    expect(doc.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "one " }, { type: "paste", attrs: { key: entry.key } }, { type: "text", text: " two" }] },
      { type: "paragraph" },
      { type: "paragraph", content: [{ type: "text", text: stray }] }
    ]);
  });

  test("the document serializes back to the string it came from", () => {
    const text = `one ${entry.mark} two\n\nthree${entry.mark}`;

    expect(wordsText(wordsDoc(text, [entry]), [entry])).toBe(text);
  });

  test("a hard break serializes as a line break", () => {
    const doc = { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] }] };

    expect(wordsText(doc, [])).toBe("a\nb");
  });

  test("offsets and positions agree, a mark counting as one position", () => {
    const text = `ab${entry.mark}cd\nef`;
    const doc = wordsDoc(text, [entry]);
    const after = 2 + entry.mark.length;

    expect(positionAt(doc, 0, [entry])).toBe(1);
    expect(positionAt(doc, 2, [entry])).toBe(3);
    expect(positionAt(doc, after, [entry])).toBe(4);
    expect(positionAt(doc, after + 2, [entry])).toBe(6);
    expect(positionAt(doc, after + 3, [entry])).toBe(8);
    expect(offsetAt(doc, 1, [entry])).toBe(0);
    expect(offsetAt(doc, 4, [entry])).toBe(after);
    expect(offsetAt(doc, 8, [entry])).toBe(after + 3);

    for (const offset of [0, 1, 2, after, after + 1, after + 2, after + 3, text.length]) {
      expect(offsetAt(doc, positionAt(doc, offset, [entry]), [entry])).toBe(offset);
    }
  });
});
