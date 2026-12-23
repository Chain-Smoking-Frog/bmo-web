import { describe, expect, mock, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { computed, nextTick, ref, watch } from "vue";

import KO from "../../fixtures/app/domain/text-reading.test.ko.json";

// A text read in the reader's language under its original. What is pinned here is what the screen cannot show by
// itself: a text already in the reader's language asks nothing, two places asking for one text share one ask, a
// translator too busy or failing says so and is asked again on retry, and a console naming no translator asks nothing.

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["computed", "ref", "watch"]);
globals.ref = ref;
globals.computed = computed;
globals.watch = watch;

let named = true;
let answer: (texts: readonly string[]) => Promise<{ text: string; whole: boolean; untranslated?: boolean }[]> = async (texts) =>
  texts.map((text) => ({ text: `ko:${text}`, whole: true }));
const asks: string[][] = [];
// The language each ask named, in order.
const languages: string[] = [];

class Refused extends Error {
  constructor(readonly statusCode: number) {
    super("refused");
  }
}

// The console's own translation route, as the composable asks it.
globals.$fetch = async (url: string, options: { body: { language: string; originals: string[] } }) => {
  if (url !== "/api/translations") throw new Error(`unexpected ${url}`);

  asks.push([...options.body.originals]);
  languages.push(options.body.language);

  return { readings: await answer(options.body.originals) };
};

mock.module("bmo-ui/app/domain/translation", () => ({ hasTranslator: () => named }));

const { useAskedReading, wantsReading, readerLanguage, readingsOf } = await import("../../../apps/web/app/domain/text-reading");

const settle = async (): Promise<void> => {
  for (let round = 0; round < 5; round += 1) await nextTick();
};

describe("a text's reading", () => {
  test("a text in the reader's language, or an empty one, takes none", async () => {
    expect(wantsReading(KO.done, "ko")).toBe(false);
    expect(wantsReading("  ", "ko")).toBe(false);
    expect(wantsReading("The work is done.", "ko")).toBe(true);
    expect(readerLanguage("ko-KR")).toBe("ko");
    expect(readerLanguage("en")).toBe("en");
    expect(readerLanguage("ja")).toBe("ja");
    expect(readerLanguage("zh-CN")).toBe("zh-CN");
    expect(readerLanguage("zh-TW")).toBe("zh-CN");
    expect(() => readerLanguage("fr")).toThrow("the console's locale fr is none of its languages");

    asks.length = 0;
    const { reading, ask } = useAskedReading(() => KO.done, () => "ko");

    ask();
    await settle();
    expect(reading.value).toEqual({ kind: "none" });
    expect(asks).toEqual([]);
  });

  test("a Japanese and a Chinese reader take a reading of a text not already in their language", async () => {
    // Kana and Han characters counted out of their blocks, so no letter of either language is written here.
    const kana = (many: number): string => String.fromCodePoint(...Array.from({ length: many }, (_, at) => 0x3042 + at * 2));
    const han = (many: number): string => String.fromCodePoint(...Array.from({ length: many }, (_, at) => 0x4e00 + at * 7));
    const japanese = `${kana(6)}${han(3)} React ${kana(2)}`;
    const chinese = `${han(6)} React`;

    expect(wantsReading("The work is done.", "ja")).toBe(true);
    expect(wantsReading(KO.done, "ja")).toBe(true);
    expect(wantsReading(japanese, "ja")).toBe(false);
    expect(wantsReading("The work is done.", "zh-CN")).toBe(true);
    expect(wantsReading(KO.done, "zh-CN")).toBe(true);
    expect(wantsReading(japanese, "zh-CN")).toBe(true);
    expect(wantsReading(chinese, "zh-CN")).toBe(false);
    expect(wantsReading("`code` 42", "ja")).toBe(false);

    asks.length = 0;
    answer = async (texts) => texts.map(() => ({ text: japanese, whole: true }));

    const { reading, ask } = useAskedReading(() => "Read in Japanese.", () => "ja");

    ask();
    await settle();
    expect(reading.value).toEqual({ kind: "read", text: japanese, whole: true });
    expect(asks).toEqual([["Read in Japanese."]]);
    expect(languages.at(-1)).toBe("ja");
  });

  test("an English text is asked for on a press and lands as it arrives, and two places share one ask", async () => {
    asks.length = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((done) => (release = done));

    answer = async (texts) => {
      await gate;
      return texts.map((text) => ({ text: `ko:${text}`, whole: true }));
    };

    const one = useAskedReading(() => "Shared words.", () => "ko");
    const other = useAskedReading(() => "Shared words.", () => "ko");

    one.ask();
    other.ask();
    expect(one.reading.value).toEqual({ kind: "asking" });
    release();
    await settle();

    expect(one.reading.value).toEqual({ kind: "read", text: "ko:Shared words.", whole: true });
    expect(other.reading.value).toEqual({ kind: "read", text: "ko:Shared words.", whole: true });
    expect(asks).toEqual([["Shared words."]]);
  });

  test("a reading not whole says so", async () => {
    answer = async (texts) => texts.map((text) => ({ text, whole: false }));

    const { reading, ask } = useAskedReading(() => "Partly read.", () => "ko");

    ask();
    await settle();
    expect(reading.value).toEqual({ kind: "read", text: "Partly read.", whole: false });
  });

  test("a translator too busy reads as busy, a failing one as failed, and a press asks again", async () => {
    answer = async (texts) => texts.map((text) => ({ text, whole: false, untranslated: true }));

    const busy = useAskedReading(() => "Busy words.", () => "ko");

    busy.ask();
    await settle();
    expect(busy.reading.value).toEqual({ kind: "busy" });

    answer = async () => {
      throw new Refused(403);
    };

    const failing = useAskedReading(() => "Failing words.", () => "ko");

    failing.ask();
    await settle();
    expect(failing.reading.value).toEqual({ kind: "failed" });

    asks.length = 0;
    answer = async (texts) => texts.map((text) => ({ text: `ko:${text}`, whole: true }));
    failing.ask();
    await settle();
    expect(failing.reading.value).toEqual({ kind: "read", text: "ko:Failing words.", whole: true });
    expect(asks).toEqual([["Failing words."]]);
  });

  test("a console naming no translator asks nothing", async () => {
    named = false;
    asks.length = 0;

    const { reading, blocked, ask } = useAskedReading(() => "Untranslatable here.", () => "ko");

    ask();
    await settle();
    expect(reading.value).toEqual({ kind: "none" });
    expect(blocked.value).toBe("absent");
    expect(asks).toEqual([]);
    named = true;
  });
});

describe("a reading asked for by a press", () => {
  test("asks nothing until the action is pressed, and lands under the original", async () => {
    named = true;
    asks.length = 0;
    answer = async (texts) => texts.map((text) => ({ text: `ko:${text}`, whole: true }));

    const asked = useAskedReading(() => "Memory words.", () => "ko");

    await settle();
    expect(asked.reading.value).toEqual({ kind: "none" });
    expect(asked.blocked.value).toBeNull();
    expect(asks).toEqual([]);

    asked.ask();
    await settle();

    expect(asked.reading.value).toEqual({ kind: "read", text: "ko:Memory words.", whole: true });
    expect(asks).toEqual([["Memory words."]]);
  });

  test("stands disabled with its reason where no translator is named", async () => {
    named = false;
    asks.length = 0;

    const asked = useAskedReading(() => "Memory words.", () => "ko");

    asked.ask();
    await settle();

    expect(asked.blocked.value).toBe("absent");
    expect(asks).toEqual([]);
    named = true;
  });

  test("stands disabled with its reason where the translator answers too busy, until it is asked again", async () => {
    named = true;
    asks.length = 0;
    answer = async (texts) => texts.map((text) => ({ text, whole: false, untranslated: true }));

    const asked = useAskedReading(() => "Busy memory.", () => "ko");

    asked.ask();
    await settle();
    expect(asked.blocked.value).toBe("busy");
    expect(asked.reading.value).toEqual({ kind: "busy" });

    answer = async (texts) => texts.map((text) => ({ text: `ko:${text}`, whole: true }));
    asked.ask();
    await settle();

    expect(asked.blocked.value).toBeNull();
    expect(asked.reading.value).toEqual({ kind: "read", text: "ko:Busy memory.", whole: true });
  });

  test("another text clears the reading asked for before", async () => {
    named = true;
    answer = async (texts) => texts.map((text) => ({ text: `ko:${text}`, whole: true }));

    const text = ref("First words.");
    const asked = useAskedReading(() => text.value, () => "ko");

    asked.ask();
    await settle();
    expect(asked.reading.value.kind).toBe("read");

    text.value = "Second words.";
    await settle();

    expect(asked.reading.value).toEqual({ kind: "none" });
  });

  test("many texts are asked a call's worth at a time, each once, a failed call leaving the next to go", async () => {
    const texts = Array.from({ length: 20 }, (_, at) => `Listed ${at}.`);
    let calls = 0;

    answer = async (batch) => {
      calls += 1;
      if (calls === 1) throw new Refused(500);

      return batch.map((text) => ({ text: `ko:${text}`, whole: true }));
    };
    asks.length = 0;

    const first = readingsOf([...texts, texts[0]!], "ko");
    const again = readingsOf([texts[19]!], "ko");
    const came = await Promise.allSettled([...first, ...again]);

    expect(asks.map((batch) => batch.length)).toEqual([16, 4]);
    expect(came.map((one) => one.status === "fulfilled")).toEqual([...Array(16).fill(false), true, true, true, true, false, true]);
  });
});
