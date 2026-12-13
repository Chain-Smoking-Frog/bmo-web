import { describe, expect, test } from "bun:test";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { HeldItem } from "../../../apps/web/shared/types";

// The held items as the side panel's notices tab reads them (docs/web.md, 「The side panel」): the items bmo-job lists
// as held, each its number, its title, why it is held and the moments its hold waits for, the newest first; a member
// reads their own items' alone.

// One held item as bmo-job lists it, with its hold and the labels it carries.
const item = (id: number, hold: unknown, labels: Record<string, string> = {}) => ({
  id,
  title: `item-${id}`,
  brief: "",
  goal: "reach it",
  background: null,
  conversation: [],
  queueName: "default",
  priority: 0,
  state: "held",
  hold,
  labels
});

const LISTED = [
  item(4755, { at: 10, reason: "  after #4745 goes live  ", waitsFor: [{ item: 4745, until: "live", outcome: "met", endedAt: 20 }] }, { account: "5" }),
  item(4756, { at: 10, reason: "after #4745 goes live", waitsFor: [{ item: 4745, until: "live", outcome: null, endedAt: null }] }, { account: "6" }),
  item(4700, { at: 10, reason: "the owner's own" })
];

const job = standIn("JOB", (one) => (one.method === "GET" && one.path.startsWith("/items?") ? answer({ items: LISTED, more: false }) : answer({}, 404)));
const handler = await routeOf<HeldItem[]>(import("../../../apps/web/server/api/todos/held.get"));

describe("the held items in the notices tab", () => {
  test("lists every held item with its reason and what its hold waits for, the newest first", async () => {
    job.asked.length = 0;

    const { status, answer: held } = await asked(handler, {});

    expect(status).toBe(200);
    expect(job.asked.map((one) => new URL(one.path, "http://job").searchParams.get("state"))).toEqual(["held"]);
    expect(held).toEqual([
      { id: 4756, title: "item-4756", reason: "after #4745 goes live", waits: [{ item: 4745, until: "live", outcome: null }] },
      { id: 4755, title: "item-4755", reason: "after #4745 goes live", waits: [{ item: 4745, until: "live", outcome: "met" }] },
      { id: 4700, title: "item-4700", reason: "the owner's own", waits: [] }
    ]);
  });

  test("lists a member's own held items alone", async () => {
    const { answer: held } = await asked(handler, { context: { todoAccount: 5 } });

    expect(held?.map((one) => one.id)).toEqual([4755]);
  });
});
