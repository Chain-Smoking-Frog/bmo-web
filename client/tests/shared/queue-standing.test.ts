import { describe, expect, test } from "bun:test";

import { reasonWords, waitReasonWords, waitedItems, waitingWords } from "../../apps/web/shared/queue-standing";

import type { ItemPlaceState, ItemWait, WaitedItem, WaitPart } from "../../apps/web/shared/types";
import type { Translate } from "../../apps/web/shared/wording";

// The console's own words for why an item in the queue waits and for what it waits for (docs/web.md, the TODO
// panel's section): the reason kept on the item itself, and the condition read part by part off the answer the
// agency made of the item's two labels. Each line is read here as the pack key its form chose and the values handed
// to it, so one check says what every one of the four languages will say; the packs' own shape is the i18n tests'
// to hold.

// A Translate that answers a key with the key, and its values after it.
// The console's one table of places is the caller's policy, so this test hands in a reading of its own: a place is
// named by the word the caller wears for it, which is what the row of that item wears beside it.
const placeWord = (state: ItemPlaceState) => `place:${state}`;

const said: Translate = (key, params) => (params === undefined ? key : `${key} ${JSON.stringify(params)}`);

// A moment read as the figure it was handed at, so the check sees what the screen's own form would be given.
const moment = (at: number): string => `at:${at}`;

// A part as the agency answers it: only the keys of its own form, every other key missing. `come` stands at its
// usual answer, that the thing has yet to come; the cases below name the other two readings where they check them.
function part(over: Partial<WaitPart>): WaitPart {
  return { kind: "item-end", raw: "", come: false, ...over };
}

// A wait as the agency answers it: the orderer's two words, and the parts, absent where the list is not answered.
function wait(parts: WaitPart[] | undefined, reason: string | null = null, named: string | null = null): ItemWait {
  return parts === undefined ? { named, reason } : { named, reason, parts };
}

const texts = (words: { lines: { text: string }[] } | null): string[] => (words?.lines ?? []).map((one) => one.text);

describe("what holds a queued item back", () => {
  test("says every seat resting for peak hours apart from the seats a person rests", () => {
    expect(reasonWords(said, "agents_peak_resting")).toBe("todo.label.standing_agents_peak_resting");
    expect(reasonWords(said, "agents_resting")).toBe("todo.label.standing_agents_resting");
  });
});

describe("the reason an item waits under, kept on the item itself", () => {
  // The code the job service answers beside a `waiting` item's `waitReason`, kept on the item at the moment the
  // event that put it in the queue happened (the job service's `docs/api.md`, "Its waiting reason"; the agency's
  // `docs/api.md`, 「item states」).
  test("is the console's short word for a code it has words for, and nothing for one it has not", () => {
    expect(waitReasonWords(said, "raised")).toBe("todo.label.reason_raised");
    expect(waitReasonWords(said, "approved")).toBe("todo.label.reason_approved");
    expect(waitReasonWords(said, "close-wait")).toBeNull();
    expect(waitReasonWords(said, "job-stopped")).toBe("todo.label.reason_job_stopped");
    expect(waitReasonWords(said, "hold-released")).toBe("todo.label.reason_hold_released");
    expect(waitReasonWords(said, "lease-released")).toBe("todo.label.reason_lease_released");
    expect(waitReasonWords(said, "lease-expired")).toBe("todo.label.reason_lease_expired");
    expect(waitReasonWords(said, "queued")).toBe("todo.label.reason_queued");
    expect(waitReasonWords(said, "a-reason-the-agency-adds-later")).toBeNull();
    expect(waitReasonWords(said, null)).toBeNull();
    expect(waitReasonWords(said, undefined)).toBeNull();
  });
});

describe("the items a wait's parts name", () => {
  test("are none where the parts are a moment and a seat exactly as the agency answers them, keys of other forms missing", () => {
    const answered = JSON.parse(
      '{"named":"@coder-02, 1700000000000","reason":null,"parts":[{"kind":"seat","seat":"coder-02","raw":"@coder-02","come":false},{"kind":"moment","at":1700000000000,"raw":"1700000000000","come":false}]}'
    ) as ItemWait;

    expect(waitedItems(answered)).toEqual([]);
    expect(waitedItems(JSON.parse('{"named":"1700000000000","reason":null,"parts":[{"kind":"moment","at":1700000000000,"raw":"1700000000000","come":false}]}') as ItemWait)).toEqual([]);
  });

  test("take no value under `item` that is not a whole number as an item", () => {
    const odd = JSON.parse(
      '[{"kind":"item-end","item":"9","raw":"#9","come":false},{"kind":"item-end","item":9.5,"raw":"#9","come":false},{"kind":"item-end","item":null,"raw":"#9","come":false},{"kind":"item-end","raw":"#9","come":false}]'
    ) as WaitPart[];

    expect(waitedItems(wait(odd))).toEqual([]);
  });

  test("are each read once, in the order the label wrote them, and no seat or moment among them", () => {
    expect(
      waitedItems(
        wait([part({ item: 9, raw: "#9" }), part({ kind: "item-deploy", item: 7, raw: "#7:deploy" }), part({ item: 9, raw: "#9" }), part({ kind: "seat", seat: "a", raw: "@a" })])
      )
    ).toEqual([9, 7]);
    expect(waitedItems(wait([]))).toEqual([]);
    expect(waitedItems(wait(undefined))).toEqual([]);
    expect(waitedItems(null)).toEqual([]);
  });
});

describe("what an item waits for", () => {
  const known: WaitedItem[] = [
    { item: 9, title: "fix the door", state: "working" },
    { item: 7, title: null, state: "unread" },
    { item: 12, title: "open the gate", state: "unread" }
  ];

  test("says nothing at all where the item waits on nothing", () => {
    expect(waitingWords(said, null, known, moment, placeWord)).toBeNull();
    expect(waitingWords(said, undefined, known, moment, placeWord)).toBeNull();
  });

  test("gives every part its own line, in the order the label wrote them, each form with its own value", () => {
    const words = waitingWords(
      said,
      wait(
        [
          part({ item: 9, raw: "#9", come: false }),
          part({ kind: "item-deploy", item: 7, raw: "#7:deploy", come: false }),
          part({ kind: "seat", seat: "coder-02", raw: "@coder-02", come: false }),
          part({ kind: "moment", at: 1_700_000_000_000, raw: "1700000000000", come: true }),
          part({ kind: "unknown", raw: "seven-ish" })
        ],
        "until the release is cut",
        "#9,#7:deploy,@coder-02,1700000000000,seven-ish"
      ),
      known,
      moment,
      placeWord
    )!;

    expect(texts(words)).toEqual([
      `todo.label.wait_ref_state ${JSON.stringify({ id: 9, title: "fix the door", state: "place:working" })} todo.label.wait_form_end`,
      `todo.label.wait_ref_gone ${JSON.stringify({ id: 7 })} todo.label.wait_form_deploy`,
      `todo.label.wait_form_seat ${JSON.stringify({ seat: "coder-02" })}`,
      `todo.label.wait_form_moment ${JSON.stringify({ at: "at:1700000000000" })} todo.label.wait_come`,
      `todo.label.wait_form_unknown ${JSON.stringify({ said: "seven-ish" })}`
    ]);
    expect(words.lines.map((one) => one.item)).toEqual([9, 7, null, null, null]);
    expect(words.note).toBe("until the release is cut");
  });

  test("names an item it could not read as that, and one the service does not hold as gone, apart from each other", () => {
    const words = waitingWords(said, wait([part({ item: 12, raw: "#12" }), part({ item: 7, raw: "#7" }), part({ item: 11, raw: "#11" })], null, "#12,#7,#11"), known, moment, placeWord)!;

    expect(texts(words)).toEqual([
      // An item whose place was read as nothing said is named with the word its own row would wear for that.
      `todo.label.wait_ref_state ${JSON.stringify({ id: 12, title: "open the gate", state: "place:unread" })} todo.label.wait_form_end`,
      `todo.label.wait_ref_gone ${JSON.stringify({ id: 7 })} todo.label.wait_form_end`,
      `todo.label.wait_ref_unread ${JSON.stringify({ id: 11 })} todo.label.wait_form_end`
    ]);
  });

  test("says a wait whose every part has come once, under the parts, and marks no part of it", () => {
    const words = waitingWords(said, wait([part({ item: 9, raw: "#9", come: true }), part({ kind: "moment", at: 5, raw: "5", come: true })], null, "#9,5"), known, moment, placeWord)!;

    expect(texts(words)).toEqual([
      `todo.label.wait_ref_state ${JSON.stringify({ id: 9, title: "fix the door", state: "place:working" })} todo.label.wait_form_end`,
      `todo.label.wait_form_moment ${JSON.stringify({ at: "at:5" })}`,
      "todo.label.wait_all_come"
    ]);
  });

  test("marks the parts that have come while another stands behind, and says a part whose reading failed as not known", () => {
    const words = waitingWords(
      said,
      wait([part({ item: 9, raw: "#9", come: true }), part({ kind: "seat", seat: "coder-02", raw: "@coder-02", come: false }), part({ kind: "moment", at: 5, raw: "5", come: null })], null, "#9,@coder-02,5"),
      known,
      moment,
      placeWord
    )!;

    expect(texts(words)).toEqual([
      `todo.label.wait_ref_state ${JSON.stringify({ id: 9, title: "fix the door", state: "place:working" })} todo.label.wait_form_end todo.label.wait_come`,
      `todo.label.wait_form_seat ${JSON.stringify({ seat: "coder-02" })}`,
      `todo.label.wait_form_moment ${JSON.stringify({ at: "at:5" })} todo.label.wait_come_unknown`
    ]);
  });

  test("never asks whether a form it does not know has come, and keeps the words it was written in", () => {
    const words = waitingWords(said, wait([part({ kind: "unknown", raw: "its close landed", come: null })], "the reason", "its close landed"), [], moment, placeWord)!;

    expect(texts(words)).toEqual([`todo.label.wait_form_unknown ${JSON.stringify({ said: "its close landed" })}`]);
  });

  test("says a wait with nothing named as none named, and words no part could be read from as that", () => {
    expect(texts(waitingWords(said, wait([], "until the release is cut"), [], moment, placeWord))).toEqual(["todo.label.wait_none"]);
    expect(texts(waitingWords(said, wait([], null, " , "), [], moment, placeWord))).toEqual([`todo.label.wait_no_part ${JSON.stringify({ said: " , " })}`]);
  });

  test("leaves the reason standing alone where the agency answers no list at all", () => {
    const words = waitingWords(said, wait(undefined, "the change before this one goes live", "#4483"), [], moment, placeWord)!;

    expect(words.lines).toEqual([]);
    expect(words.note).toBe("the change before this one goes live");
  });

  test("carries the note beside the parts, and none where the orderer left none", () => {
    expect(waitingWords(said, wait([part({ kind: "seat", seat: "a", raw: "@a", come: false })], null, "@a"), [], moment, placeWord)!.note).toBeNull();
    expect(waitingWords(said, wait([part({ kind: "seat", seat: "a", raw: "@a", come: false })], "until the release is cut", "@a"), [], moment, placeWord)!.note).toBe("until the release is cut");
  });
});

describe("what an item waits for, read off the agency's own answer", () => {
  test("says a moment and a seat whose answer holds no item key as those, no line of them naming an item", () => {
    const answered = JSON.parse(
      '{"named":"@coder-02, 1700000000000","reason":null,"parts":[{"kind":"seat","seat":"coder-02","raw":"@coder-02","come":false},{"kind":"moment","at":1700000000000,"raw":"1700000000000","come":false}]}'
    ) as ItemWait;
    const words = waitingWords(said, answered, [], moment, placeWord)!;

    expect(texts(words)).toEqual([
      `todo.label.wait_form_seat ${JSON.stringify({ seat: "coder-02" })}`,
      `todo.label.wait_form_moment ${JSON.stringify({ at: "at:1700000000000" })}`
    ]);
    expect(words.lines.map((one) => one.item)).toEqual([null, null]);
  });
});
