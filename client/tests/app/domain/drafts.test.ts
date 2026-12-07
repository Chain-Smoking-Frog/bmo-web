import { describe, expect, test } from "bun:test";

import { draftKey, draftText, joinedDrafts, moveRoomDraft, seededText } from "../../../apps/web/app/domain/drafts";
import { composedText, pastedOf } from "../../../apps/web/app/domain/pasted";
import { wording } from "../../../apps/web/shared/wording";
import KO from "../../fixtures/app/domain/drafts.test.ko.json";

describe("where a draft is kept", () => {
  test("one key to a page, under the prefix the browser's other choices use", () => {
    expect(draftKey("room", -1001)).toBe("bmo-web.draft.room.-1001");
    expect(draftKey("gate", "content-judge")).toBe("bmo-web.draft.gate.content-judge");
    expect(draftKey("launch", "worker")).toBe("bmo-web.draft.launch.worker");
  });

  test("no two prompts share one key", () => {
    expect(draftKey("room", -1001)).not.toBe(draftKey("room", -1002));
    expect(draftKey("gate", "output-decide")).not.toBe(draftKey("gate", "output-verify"));
    expect(draftKey("launch", "search")).not.toBe(draftKey("launch", "browse"));
  });
});

describe("reading a draft back", () => {
  test("gives the words as they were typed", () => {
    expect(draftText(KO.line_21)).toBe(KO.line_21);
  });

  test("gives nothing where the browser holds nothing", () => {
    expect(draftText(null)).toBe("");
  });
});

// A room given another number takes the old number's draft with it (docs/web.md, 「A room given another number」).
describe("a draft whose room was given another number", () => {
  const words = (text: string) => ({ text, pasted: [] });

  test("goes behind the words standing there, and alone where either is empty", () => {
    expect(joinedDrafts(wording, words("new"), words("old"))).toEqual(words("new\nold"));
    expect(joinedDrafts(wording, words(""), words("old"))).toEqual(words("old"));
    expect(joinedDrafts(wording, words("new"), words(""))).toEqual(words("new"));
    expect(joinedDrafts(wording, words("new\nold"), words("old"))).toEqual(words("new\nold"));
  });

  test("keeps every paste's own words where both number theirs the same", () => {
    const standing = pastedOf(wording, "the new room's");
    const first = pastedOf(wording, "the old room's");
    const second = pastedOf(wording, "the old room's second", [first]);
    const joined = joinedDrafts(wording, { text: `a ${standing.mark}`, pasted: [standing] }, { text: `b ${second.mark} ${first.mark}`, pasted: [first, second] });

    expect(first.mark).toBe(standing.mark);
    expect(joined.pasted.map((entry) => entry.key)).toEqual(["paste1", "paste3", "paste2"]);
    expect(composedText(joined.text, joined.pasted)).toBe("a the new room's\nb the old room's second the old room's");
  });

  function browser(held: Record<string, string>, full = false) {
    const kept = new Map(Object.entries(held));

    return {
      kept,
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error("the storage is full");

        kept.set(key, value);
      },
      removeItem: (key: string) => void kept.delete(key)
    };
  }

  test("is moved once however often it is asked, its pastes with it", () => {
    const paste = pastedOf(wording, "pasted");
    const storage = browser({ [draftKey("room", -1)]: `old ${paste.mark}`, [`${draftKey("room", -1)}.pasted`]: JSON.stringify([paste]), [draftKey("room", -2)]: "new" });

    moveRoomDraft(wording, -1, -2, storage);

    const after = { [draftKey("room", -2)]: `new\nold ${paste.mark}`, [`${draftKey("room", -2)}.pasted`]: JSON.stringify([paste]) };

    expect(Object.fromEntries(storage.kept)).toEqual(after);

    moveRoomDraft(wording, -1, -2, storage);
    expect(Object.fromEntries(storage.kept)).toEqual(after);
  });

  test("stands where it did in a browser that refuses the write", () => {
    const held = { [draftKey("room", -1)]: "old", [draftKey("room", -2)]: "new" };
    const storage = browser(held, true);

    moveRoomDraft(wording, -1, -2, storage);
    expect(Object.fromEntries(storage.kept)).toEqual(held);
  });
});

describe("a line a reply puts at the head of a draft", () => {
  test("stands ahead of the words already typed, once however often it is put", () => {
    const line = `${wording("side.message.reply_check", { id: 4711 })} `;

    expect(seededText("", line)).toBe(line);
    expect(seededText("half a thought", line)).toBe(`${line}half a thought`);
    expect(seededText(seededText("half a thought", line), line)).toBe(`${line}half a thought`);
  });
});
