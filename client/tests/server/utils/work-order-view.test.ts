import { describe, expect, test } from "bun:test";

import "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { Asked } from "../../support/units";

// An item's work order read from a stand-in bmo-job and laid out as the console's order: each step of the fixed
// order is one task, counted from one and run in turn, so the steps stand once each, named by their place among them.

const [first, second, third] = ["Lay out the workplace", "Place the runs", "Check on a real machine"];
const steps = [first, second, third];
const tasks = [
  { id: 9, itemId: 7, stage: 1, title: first, state: "done", assigneeName: null, changedAt: 1_790_000_000_000 },
  { id: 10, itemId: 7, stage: 2, title: second, state: "current", assigneeName: null, changedAt: 1_790_000_000_000 },
  { id: 11, itemId: 7, stage: 3, title: third, state: "waiting", assigneeName: null, changedAt: 1_790_000_000_000 }
];

// An item one job carries through four stages, its second stage under way. Its review entries stand as the agency
// writes them: the job named once at its start under its first stage, and once at the end of every turn that
// reported, each moment in the milliseconds the job service keeps.
const AT = 1_800_000_000_000;
const four = ["Read the ground", "Dig", "Set", "Check the work"];
const fourTasks = four.map((title, index) => ({
  id: 20 + index,
  itemId: 8,
  stage: index + 1,
  title,
  state: index === 0 ? "done" : index === 1 ? "current" : "waiting",
  assigneeName: null,
  changedAt: AT
}));

function mark(id: number, kind: string, stage: number | null, job: number, at: number): Record<string, unknown> {
  return { id, itemId: 8, ref: `job:${job}`, stage, round: 1, kind, body: "", actorName: "agency", labels: {}, createdAt: at };
}

standIn("JOB", (asked: Asked) => {
  const path = new URL(asked.path, "http://job").pathname;

  if (path === "/items/7/work-order") {
    return answer({ itemId: 7, purpose: "Run a PC", directive: "Do it", steps, state: "running", changedAt: 1_790_000_000_000 });
  }
  if (path === "/items/7/work-order/tasks") return answer({ items: tasks, more: false });
  if (path === "/items/7/reviews") {
    return answer({
      items: [
        { id: 1, itemId: 7, ref: "job:1", stage: 1, round: 1, kind: "report", body: "found", actorName: "agency", labels: {}, createdAt: 1 },
        { id: 2, itemId: 7, ref: "job:1", stage: 1, round: 2, kind: "rejection", body: "again", actorName: "agent-a", labels: {}, createdAt: 2 },
        { id: 3, itemId: 7, ref: "job:1", stage: 1, round: 3, kind: "rejection", body: "once more", actorName: "agent-a", labels: {}, createdAt: 3 },
        { id: 4, itemId: 7, ref: "job:2", stage: 1, round: 1, kind: "opened", body: "", actorName: "agency", labels: {}, createdAt: 4 },
        { id: 5, itemId: 7, ref: "item:7", stage: 3, round: 1, kind: "ruling", body: "later", actorName: "agent-a", labels: {}, createdAt: 5 }
      ],
      more: false
    });
  }

  if (path === "/items/8/work-order") {
    return answer({ itemId: 8, purpose: "Four stages", directive: "Do it in order", steps: four, state: "running", changedAt: AT });
  }
  if (path === "/items/8/work-order/tasks") return answer({ items: fourTasks, more: false });
  if (path === "/items/8/reviews") {
    return answer({
      items: [mark(1, "opened", 1, 4, AT), mark(2, "report", 1, 4, AT + 600_000), mark(3, "pass", 1, 4, AT + 610_000), mark(4, "question", null, 4, AT + 620_000)],
      more: false
    });
  }

  // A job the review named without entering a moment of its own: the order knows where the work ran, not when.
  if (path === "/items/9/work-order") {
    return answer({ itemId: 9, purpose: "One stage", directive: "Do it", steps: [first], state: "running", changedAt: AT });
  }
  if (path === "/items/9/work-order/tasks") {
    return answer({ items: [{ id: 30, itemId: 9, stage: 1, title: first, state: "done", assigneeName: null, changedAt: AT }], more: false });
  }
  if (path === "/items/9/reviews") {
    return answer({
      items: [{ id: 1, itemId: 9, ref: "job:6", stage: 1, round: 1, kind: "question", body: "where", actorName: "agency", labels: {}, createdAt: AT }],
      more: false
    });
  }

  return answer({ code: "not-found", error: "no such item" }, 404);
});

const { readWorkOrder, workOrderView } = await import("../../../apps/web/server/utils/work-order-view");
const { workSteps } = await import("../../../apps/web/app/domain/workorder");

describe("an item's fixed work order", () => {
  test("counts each step's rejections from the item's review, by the stage they stand under", async () => {
    const order = await readWorkOrder(7);

    expect(order?.tasks.map((task) => task.rejections)).toEqual([2, 0, 0]);
  });

  // The stage number rides along so the step's line is met by the figures of that stage's runs (docs/web.md,
  // 「The progress stepper」).
  test("keeps each task's number in the plan", async () => {
    const order = await readWorkOrder(7);

    expect(order?.tasks.map((task) => task.stage)).toEqual([1, 2, 3]);
  });

  test("names each step's job from the review entries under its stage, the running one the newest job before any", async () => {
    const order = await readWorkOrder(7);

    expect(order?.tasks.map((task) => task.jobId)).toEqual([2, 2, null]);
  });

  test("stands each step once, named by its place and titled by its own step, the current one alone at work", async () => {
    const order = await readWorkOrder(7);

    expect(order).not.toBeNull();
    expect(order?.stages).toEqual([]);

    const laid = workSteps((key, values) => `${key}${values ? JSON.stringify(values) : ""}`, workOrderView(order!));

    expect(laid.map((step) => [step.name, step.title, step.state])).toEqual([
      ['todo.label.step_stage_place{"n":1,"of":3}', first, "done"],
      ['todo.label.step_stage_place{"n":2,"of":3}', second, "running"],
      ['todo.label.step_stage_place{"n":3,"of":3}', third, "pending"]
    ]);
  });

  test("holds each stage of a job that ran several to its own stretch of that job's log", async () => {
    const order = await readWorkOrder(8);

    expect(order?.tasks.map((task) => task.jobId)).toEqual([4, 4, null, null]);
    // The entry naming the job started opens the stage that reported, which closes where its own report landed;
    // the stage under way opens where the report before it landed and closes nowhere; and a stage no job reached
    // holds no stretch at all.
    expect(order?.tasks.map((task) => task.logStretch)).toEqual([
      { from: 1_800_000_000, to: 1_800_000_600 },
      { from: 1_800_000_600, to: null },
      null,
      null
    ]);
  });

  test("leaves a job whole that the review named without a moment of its own", async () => {
    const order = await readWorkOrder(9);

    expect(order?.tasks.map((task) => task.logStretch)).toEqual([{ from: null, to: null }]);
  });
});
