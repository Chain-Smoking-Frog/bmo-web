import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { ITEM_LINK, itemBook, itemLinkAt, itemLinkId, itemLinkIn, itemTipLabel, itemTipLines } from "../../../apps/web/app/domain/item-tips";
import { placeOf, withPlace } from "../../support/item-place";

import type { TodoItem } from "../../../apps/web/shared/types";

// The fields the tooltip reads; the rest of a row says nothing to it.
function item(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return withPlace({
    id,
    title: `Item ${id}`,
    approved: true, awaitingApproval: false,
    done: false,
    worker: null,
    heldAt: null,
    heldKind: null,
    mergedInto: null,
    progress: null,
    stopped: null,
    doneAt: null,
    ...over
  } as TodoItem);
}

// A book whose asks are answered by hand, sent only when the test says so.
function bench(answer: (ids: number[]) => Promise<TodoItem[]>) {
  const asked: number[][] = [];
  const pending: (() => void)[] = [];
  let clock = 0;
  const book = itemBook({
    read: (ids) => {
      asked.push(ids);

      return answer(ids);
    },
    now: () => clock,
    later: (send) => pending.push(send)
  });

  return {
    book,
    asked,
    send: async () => {
      for (const send of pending.splice(0)) send();

      await Promise.resolve();
      await Promise.resolve();
    },
    pass: (ms: number) => {
      clock += ms;
    }
  };
}

describe("the book the numbers are read from", () => {
  test("asks once for every number asked in the same moment, and reads a number with no item as missing", async () => {
    const run = bench(async (ids) => ids.filter((id) => id !== 3).map((id) => item(id)));

    run.book.ask([1, 2]);
    run.book.ask([2, 3]);
    expect(run.book.reading(1)).toEqual({ kind: "unread" });

    await run.send();

    expect(run.asked).toEqual([[1, 2, 3]]);
    expect(run.book.reading(1)).toMatchObject({ kind: "item", item: { title: "Item 1" } });
    expect(run.book.reading(3)).toEqual({ kind: "missing" });
  });

  test("answers from what it holds until the reading is stale, then reads it again", async () => {
    const run = bench(async (ids) => ids.map((id) => item(id)));

    run.book.ask([1]);
    await run.send();
    run.pass(29_000);
    run.book.ask([1]);
    await run.send();
    expect(run.asked).toEqual([[1]]);

    run.pass(1_000);
    run.book.ask([1]);
    await run.send();
    expect(run.asked).toEqual([[1], [1]]);
  });

  test("keeps a reading it holds when a later read fails, and says a first read failed", async () => {
    let fail = false;
    const run = bench(async (ids) => {
      if (fail) throw new Error("down");

      return ids.filter((id) => id === 1).map((id) => item(id));
    });

    run.book.ask([1]);
    await run.send();
    fail = true;
    run.pass(30_000);
    run.book.ask([1, 2]);
    await run.send();

    expect(run.book.reading(1).kind).toBe("item");
    expect(run.book.reading(2)).toEqual({ kind: "failed" });
  });
});

// Where a screen names an item by its number alone, it reaches the one component that reads the item and stands the
// tooltip on it, and writes no standing of its own (docs/web.md, 「An item by its number」): the room's running lines,
// a question's card, the work order's view and the deployment's popover all say the item's place as its own row on the
// TODO panel says it.
describe("who names an item by its number", () => {
  const SCREENS = ["RunProgress.vue", "QuestionBar.vue", "QuestionAsk.vue", "WorkView.vue", "DeployMark.vue"];

  for (const name of SCREENS) {
    test(`${name} names it through the one component and words no standing of its own`, async () => {
      const drawn = await Bun.file(new URL(`../../../apps/web/app/components/${name}`, import.meta.url)).text();

      expect(drawn).toContain("ItemTip");
      expect(drawn).not.toMatch(/stateLabel|placeWordOf|todo\.label\.state_/);
    });
  }
});

describe("what the tooltip says of an item", () => {
  test("its number and title, then its worker where it names one and where it stands", () => {
    expect(itemTipLines(wording, item(1383, { title: "Console tooltip", worker: "worker-b", place: placeOf(1383, "working", { job: 91 }) }))).toEqual({
      head: "#1383 Console tooltip",
      detail: `worker-b · ${wording("todo.label.state_working")}`
    });
    expect(itemTipLines(wording, item(12)).detail).toBe(wording("todo.label.state_waiting"));
  });
});

describe("the tooltip's one line", () => {
  test("says the item's lines, or why it cannot be named, or that it is being read", () => {
    const held = item(12, { title: "Console tooltip" });

    expect(itemTipLabel(wording, 12, { kind: "item", item: held })).toBe(`#12 Console tooltip, ${wording("todo.label.state_waiting")}`);
    expect(itemTipLabel(wording, 3, { kind: "missing" })).toBe(wording("todo.status.item_missing", { id: 3 }));
    expect(itemTipLabel(wording, 3, { kind: "failed" })).toBe(wording("todo.error.item_read_failed", { id: 3 }));
    expect(itemTipLabel(wording, 3, { kind: "unread" })).toBe(wording("todo.status.item_loading"));
  });
});

describe("the item link a pointer, a focus or a finger is on", () => {
  beforeAll(() => GlobalRegistrator.register());
  afterAll(() => GlobalRegistrator.unregister());

  function page(): { link: HTMLElement; inner: HTMLElement; other: HTMLElement } {
    document.body.innerHTML = '<p><a href="?todo=12" data-todo="12"><b>#12</b></a><a href="/x">x</a></p>';
    const [link, other] = [...document.querySelectorAll("a")];

    return { link: link!, inner: link!.querySelector("b")!, other: other! };
  }

  test("is found from itself or from inside it, and by focus from itself alone", () => {
    const { link, inner, other } = page();

    expect(link.matches(ITEM_LINK)).toBe(true);
    expect(itemLinkAt(inner)).toBe(link);
    expect(itemLinkAt(other)).toBeNull();
    expect(itemLinkAt(null)).toBeNull();
    expect(itemLinkIn(link)).toBe(link);
    expect(itemLinkIn(inner)).toBeNull();
  });

  test("names the number it carries, and none where it carries no item number", () => {
    const { link, other } = page();

    expect(itemLinkId(link)).toBe(12);
    expect(itemLinkId(other)).toBeNull();
    link.dataset.todo = "twelve";
    expect(itemLinkId(link)).toBeNull();
  });
});
