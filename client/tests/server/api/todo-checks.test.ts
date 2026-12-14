import { describe, expect, test } from "bun:test";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { wording } from "../../../apps/web/shared/wording";

import type { OwnerCheck } from "../../../apps/web/shared/types";

// The checks a supervisor left to the reader on items whose work is done, as the side panel's notices tab reads them
// (docs/web.md, 「The side panel」): the items bmo-job lists under the check's label, each its number, its title and
// the check's words; a blank check is none, the newest item comes first, and a member reads their own items' alone.
// Marking several done at once takes the label off those named that still wait for the reader, in one change.

// One item as bmo-job lists it, with the labels it carries.
const item = (id: number, labels: Record<string, string>) => ({
  id,
  title: `item-${id}`,
  brief: "",
  goal: "reach it",
  background: null,
  conversation: [],
  queueName: "default",
  priority: 0,
  state: "done",
  labels
});

const LISTED = [
  item(11, { "owner-check": "  look at the store screen  ", account: "5" }),
  item(14, { "owner-check": "run the install line", account: "6" }),
  item(12, { "owner-check": "   " }),
  item(13, { "owner-check": "top the balance up" })
];

const job = standIn("JOB", (one) => {
  if (one.method === "GET" && one.path.startsWith("/items?")) return answer({ items: LISTED, more: false });
  if (one.method === "PATCH" && one.path === "/items") return answer({ changed: (one.body?.ids as number[]).map((id) => ({ id })), refused: [] });

  return answer({}, 404);
});
const handler = await routeOf<OwnerCheck[]>(import("../../../apps/web/server/api/todos/checks.get"));
const clear = await routeOf<{ cleared: number }>(import("../../../apps/web/server/api/todos/checks.post"));

// The changes bmo-job was asked for, apart from the list read before them.
const changes = () => job.asked.filter((one) => one.method === "PATCH").map((one) => one.body);

describe("the checks left to the reader", () => {
  test("lists every item's check under its label for the whole board, the newest first, a blank one left out", async () => {
    job.asked.length = 0;

    const { status, answer: checks } = await asked(handler, {});

    expect(status).toBe(200);
    expect(job.asked.map((one) => new URL(one.path, "http://job").searchParams.get("label"))).toEqual(["owner-check"]);
    expect(checks).toEqual([
      { id: 14, title: "item-14", check: "run the install line" },
      { id: 13, title: "item-13", check: "top the balance up" },
      { id: 11, title: "item-11", check: "look at the store screen" }
    ]);
  });

  test("lists a member's own items' checks alone", async () => {
    const { answer: checks } = await asked(handler, { context: { todoAccount: 5 } });

    expect(checks).toEqual([{ id: 11, title: "item-11", check: "look at the store screen" }]);
  });
});

describe("marking the checks left to the reader done at once", () => {
  test("takes the label off those named that are listed, in one change", async () => {
    job.asked.length = 0;

    const { status, answer: done } = await asked(clear, { body: { ids: [11, 12, 14, 99] } });

    expect(status).toBe(200);
    expect(done).toEqual({ cleared: 2 });
    expect(changes()).toEqual([{ ids: [14, 11], labels: { "owner-check": null } }]);
  });

  test("takes off a member's own items' checks alone", async () => {
    job.asked.length = 0;

    const { answer: done } = await asked(clear, { body: { ids: [11, 13, 14] }, context: { todoAccount: 5 } });

    expect(done).toEqual({ cleared: 1 });
    expect(changes()).toEqual([{ ids: [11], labels: { "owner-check": null } }]);
  });

  test("changes nothing where none named waits", async () => {
    job.asked.length = 0;

    const { answer: done } = await asked(clear, { body: { ids: [] } });

    expect(done).toEqual({ cleared: 0 });
    expect(changes()).toEqual([]);
  });

  test("refuses a body that is no list of item numbers, without calling bmo-job", async () => {
    job.asked.length = 0;

    for (const body of [undefined, {}, { ids: 11 }, { ids: ["11"] }, { ids: [1.5] }]) {
      expect(await asked(clear, { body })).toMatchObject({ status: 400, message: wording("todo.error.bad_item_id") });
    }

    expect(job.asked).toEqual([]);
  });
});
