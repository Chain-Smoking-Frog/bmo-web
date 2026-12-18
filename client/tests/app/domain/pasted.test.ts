import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { PASTE_ENTRY_CHARS } from "../../../apps/web/shared/config";
import { composedText, isPasteEntry, pastedLabel, pastedOf, pasteSegments, readPasted, standingPastes, withoutMark } from "../../../apps/web/app/domain/pasted";
import KO from "../../fixtures/app/domain/pasted.test.ko.json";

describe("a long paste in the room prompt", () => {
  test("stands as a mark from the threshold on, and stays in the box below it", () => {
    expect(PASTE_ENTRY_CHARS).toBe(2_000);
    expect(isPasteEntry(KO.word.repeat(1_999))).toBe(false);
    expect(isPasteEntry(KO.word.repeat(2_000))).toBe(true);
  });

  test("is labelled by the head of its first line with words and by its length", () => {
    const pasted = pastedOf(`\n\n  The assembly is done and the tree is clean. Here is the record.\n${"x".repeat(8_000)}`);

    expect(pastedLabel(wording, pasted)).toEqual({
      head: "The assembly is done and the tree is cle…",
      size: `${pasted.text.length.toLocaleString("ko-KR")}${KO.head_size}`
    });
  });

  test("is marked by a token no one types, numbered with the lowest number the box does not hold", () => {
    const first = pastedOf("a".repeat(2_500));
    const second = pastedOf("b", [first]);

    expect(first.mark).toBe("\uE000paste1\uE001");
    expect(second.key).toBe("paste2");
    expect(second.mark).toBe("\uE000paste2\uE001");
    expect(pastedOf("c", [second]).key).toBe("paste1");
  });
});

describe("sending a box that holds marks", () => {
  test("puts each paste back as a fenced block where its mark stands, on lines of its own", () => {
    const first = pastedOf("first words");
    const second = pastedOf("second words", [first]);
    const typed = `front ${second.mark} middle ${first.mark} back`;

    expect(composedText(typed, [first, second])).toBe(
      "front \n```paste\nsecond words\n```\n middle \n```paste\nfirst words\n```\n back"
    );
  });

  test("adds no line break where one already stands, or where the box ends", () => {
    const only = pastedOf("body");

    expect(composedText(`line\n${only.mark}\nnext`, [only])).toBe("line\n```paste\nbody\n```\nnext");
    expect(composedText(only.mark, [only])).toBe("```paste\nbody\n```");
  });

  test("breaks once between two marks standing together", () => {
    const first = pastedOf("one");
    const second = pastedOf("two", [first]);

    expect(composedText(`${first.mark}${second.mark}`, [first, second])).toBe("```paste\none\n```\n```paste\ntwo\n```");
  });

  test("fences a paste that holds backticks with a longer line than any run in it", () => {
    const code = pastedOf("a\n```js\nx\n```\n````\nb");

    expect(composedText(code.mark, [code])).toBe("`````paste\na\n```js\nx\n```\n````\nb\n`````");
  });

  test("leaves a mark with no paste behind it as it is, and trims the whole", () => {
    expect(composedText(KO.loose, [])).toBe(KO.loose_trimmed);
  });

  test("still puts an old mark of the stored shape back", () => {
    const old = { key: "paste1", text: "old words", mark: "[paste 1 · 9 characters]" };

    expect(composedText(`x ${old.mark}`, [old])).toBe("x \n```paste\nold words\n```");
  });

  test("drops a paste whose mark was deleted, and brings it back with the mark", () => {
    const first = pastedOf("one");
    const second = pastedOf("two", [first]);

    expect(standingPastes(second.mark, [first, second])).toEqual([second]);
    expect(composedText(second.mark, standingPastes(second.mark, [first, second]))).toBe("```paste\ntwo\n```");
    expect(standingPastes(`${first.mark}${second.mark}`, [first, second])).toEqual([first, second]);
  });

  test("removing an entry takes its mark out of the box", () => {
    const first = pastedOf("one");

    expect(withoutMark(`${KO.before}${first.mark}${KO.after}`, first)).toBe(KO.before_after_removed);
  });
});

describe("reading a sent text back into words and pastes", () => {
  test("round-trips what composedText made, whatever the paste holds", () => {
    const body = "a\n```js\nx\n```\n````\nb\n";
    const first = pastedOf(body);
    const second = pastedOf("plain", [first]);
    const sent = composedText(`${KO.front}${first.mark}${KO.middle}${second.mark}${KO.back}`, [first, second]);

    expect(pasteSegments(sent)).toEqual([
      { kind: "words", text: KO.front, formats: [], expressions: [] },
      { kind: "paste", text: body },
      { kind: "words", text: KO.middle.slice(1), formats: [], expressions: [] },
      { kind: "paste", text: "plain" },
      { kind: "words", text: KO.back, formats: [], expressions: [] }
    ]);
  });

  test("a text with no fence is one words segment, a lone opening fence stays words", () => {
    expect(pasteSegments("just words")).toEqual([{ kind: "words", text: "just words", formats: [], expressions: [] }]);
    expect(pasteSegments("```paste\nnever closed")).toEqual([{ kind: "words", text: "```paste\nnever closed", formats: [], expressions: [] }]);
    expect(pasteSegments("")).toEqual([]);
  });

  test("closes a fence only on an identical line", () => {
    expect(pasteSegments("````paste\n```\nin\n````")).toEqual([{ kind: "paste", text: "```\nin" }]);
  });

  test("rebases formats and expressions onto the word segment they lie in, and drops those that cross", () => {
    const text = "abc\n```paste\nbody\n```\ndef";
    const formats = [
      { offset: 1, length: 2 },
      { offset: 2, length: 8 },
      { offset: 22, length: 2 },
      { offset: 14, length: 2 }
    ];
    const expressions = [{ offset: 24, length: 1 }];

    expect(pasteSegments(text, formats, expressions)).toEqual([
      { kind: "words", text: "abc", formats: [{ offset: 1, length: 2 }], expressions: [] },
      { kind: "paste", text: "body" },
      { kind: "words", text: "def", formats: [{ offset: 0, length: 2 }], expressions: [{ offset: 2, length: 1 }] }
    ]);
  });
});

describe("a paste kept with the draft", () => {
  test("reads back only what has the shape of a paste", () => {
    const kept = pastedOf(KO.word);

    expect(readPasted([kept, { key: 1 }, null, "x"])).toEqual([kept]);
    expect(readPasted("nope")).toEqual([]);
  });
});
