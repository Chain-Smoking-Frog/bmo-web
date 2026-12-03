import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { WorkOrderView } from "../../../apps/web/shared/types";

// Saving an item's work order, or reopening it with its edits, writes its words and never its plan. The plan and
// everything set on each of its steps — which repository the step works in, whether its change is examined, whether
// the plan goes past it — stand with the order, so a standing order is changed as a merge and only an item holding no
// order is given one whole, and that whole says it is finished with: the screen writes the one step it was typed
// with and nothing behind it. A read that cannot say whether an order stands is a failure and never an absent one, and
// no order is written after it.

// What the owner typed, with the spaces the route takes off.
const WORDS = { intent: "  the change  ", instruction: "  carry it out again  " };
// The plan item 7's order holds, one line to a step, each with what was set on it.
const PLAN = ["stage the change in the console", "look at it live once it is deployed"];
const STANDING = { itemId: 7, purpose: "the change", directive: "carry it out", steps: PLAN, state: "saved", changedAt: 1 };

// The order as bmo-job holds it, or null where the item has none yet.
let held: Record<string, unknown> | null = { ...STANDING };
// What the read of the order refuses with, where the test is about a read that went wrong.
let readFails: { status: number; code: string } | null = null;

const job = standIn("JOB", (one) => {
  if (one.method === "GET" && one.path === "/items/7/work-order") {
    if (readFails !== null) return answer({ code: readFails.code, error: "the read went wrong" }, readFails.status);
    if (held === null) return answer({ code: "not-found", error: "The item 7 has no work order." }, 404);

    return answer(held);
  }

  if (one.path.startsWith("/items/7/work-order/tasks")) return answer({ items: [], more: false });
  if (one.path.startsWith("/items/7/reviews")) return answer({ items: [], more: false });

  if (one.method === "PATCH") {
    held = { ...(held ?? STANDING), ...(one.body ?? {}) };

    return answer(held);
  }

  if (one.method === "PUT") {
    held = { ...STANDING, ...(one.body ?? {}), changedAt: 2 };

    return answer(held, 201);
  }

  return answer({ code: "not-found", error: "nothing here" }, 404);
});

const handler = await routeOf<WorkOrderView>("../../apps/web/server/api/todos/[id]/work-order.post");

// Every call that would have written the order, in the order bmo-job took them.
const writes = () => job.asked.filter((one) => one.method === "PUT" || one.method === "PATCH");

// The owner's press of save, or of reopening, with the words he typed.
const press = (action: "save" | "reopen") => asked(handler, { params: { id: "7" }, body: { ...WORDS, action } });

describe("saving an item's work order", () => {
  test("a standing order is changed by its words alone, and no step of its plan is sent", async () => {
    held = { ...STANDING };
    readFails = null;
    job.asked.length = 0;

    expect(await press("save")).toMatchObject({ status: 200, answer: { intent: "the change", instruction: "carry it out again" } });
    expect(writes()).toEqual([{ method: "PATCH", path: "/items/7/work-order", body: { purpose: "the change", directive: "carry it out again", state: "saved" } }]);
  });

  test("reopening a finished order takes it back to the work, and its plan stands", async () => {
    held = { ...STANDING, state: "done" };
    readFails = null;
    job.asked.length = 0;

    expect(await press("reopen")).toMatchObject({ status: 200 });
    expect(writes()).toEqual([{ method: "PATCH", path: "/items/7/work-order", body: { purpose: "the change", directive: "carry it out again", state: "running" } }]);
  });

  test("an item that holds no order is given one whole, with what was typed as its one step", async () => {
    held = null;
    readFails = null;
    job.asked.length = 0;

    expect(await press("save")).toMatchObject({ status: 200 });
    expect(writes()).toEqual([
      { method: "PUT", path: "/items/7/work-order", body: { purpose: "the change", directive: "carry it out again", steps: ["carry it out again"], state: "saved", open: false } }
    ]);
  });

  test("a read that fails is a failure, and no order is written over the plan it could not read", async () => {
    held = { ...STANDING };
    readFails = { status: 500, code: "internal" };
    job.asked.length = 0;

    expect(await press("save")).toMatchObject({ status: 502 });
    expect(writes()).toEqual([]);

    readFails = { status: 503, code: "unavailable" };
    job.asked.length = 0;

    expect(await press("reopen")).toMatchObject({ status: 503 });
    expect(writes()).toEqual([]);
  });
});
