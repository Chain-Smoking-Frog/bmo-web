import { describe, expect, test } from "bun:test";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { OwnerCheck } from "../../../apps/web/shared/types";

// The checks a supervisor left to the reader on items whose work is done, as the side panel's notices tab reads them
// (docs/web.md, 「The side panel」): the items bmo-job lists under the check's label, each its number, its title and
// the check's words; a blank check is none, the newest item comes first, and a member reads their own items' alone.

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

const job = standIn("JOB", (one) => (one.method === "GET" && one.path.startsWith("/items?") ? answer({ items: LISTED, more: false }) : answer({}, 404)));
const handler = await routeOf<OwnerCheck[]>(import("../../../apps/web/server/api/todos/checks.get"));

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
