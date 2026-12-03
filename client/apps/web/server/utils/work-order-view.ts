import { job, jobCall } from "./job";
import { readTodoReviews } from "./todos";

import type { Task, WorkOrder as JobWorkOrder } from "bmo-job-client";
import type { LogStretch, TodoReview, WorkOrder, WorkOrderView, WorkTask } from "#shared/types";

// One item's work order as bmo-job's fixed API reads it (bmo-job's `docs/api.md`, 「Work orders」): its purpose,
// directive, steps and state, and the tasks the steps are broken into. The console's own order carries far more —
// the roads each task ran, what it spent, the round it belongs to — and none of that is part of an item's order,
// so those stand empty (docs/boundary.md, 「Gaps the console meets」).

function taskOf(task: Task, review: StageReview): WorkTask {
  const running = task.state === "current";
  const jobId = review.jobs.get(task.stage) ?? (running ? review.newestJob : null);

  return {
    id: String(task.id),
    // The plan's stage number, counted from 1: what the run ledger keeps a turn's figures under, and what the
    // stage line shows them by (the agency's `docs/api.md`, 「runs」).
    stage: task.stage,
    title: task.title,
    // What the plan says of the step itself: the one repository its work changes and whether the supervisor
    // examines the work as it ends. The console reads them as written and asks nothing of them.
    repository: task.repository,
    examined: task.examined,
    role: "",
    model: "",
    instruction: task.title,
    state: task.state === "waiting" ? "pending" : task.state === "current" ? "running" : task.state,
    attempt: 1,
    rejections: review.rejections.get(task.stage) ?? 0,
    unit: null,
    jobId,
    logStretch: jobId === null ? null : logStretchOf(review.marks, task.stage, jobId, running),
    startedAt: null,
    result: null,
    artifact: null,
    error: null
  };
}

// Each step of the fixed order is one task, run in turn, so its tasks are the order's build steps alone and no
// design stage holds them (docs/boundary.md, 「Gaps the console meets」).
function orderOf(order: JobWorkOrder, tasks: readonly Task[], review: StageReview): WorkOrder {
  return {
    todoId: order.itemId,
    intent: order.purpose,
    instruction: order.directive,
    status: order.state === "draft" ? "draft" : order.state === "done" ? "done" : "active",
    phase: "implementation",
    stage: 0,
    stages: [],
    tasks: tasks.map((task) => taskOf(task, review)),
    history: [],
    control: null,
    worker: null,
    cwd: "",
    chatId: 0,
    model: "",
    error: null,
    updatedAt: Math.floor(order.changedAt / 1000)
  };
}

// What the item's review says of each stage: how many times it sent the stage back, by the stage its rejection entries
// stand under, and the job the stage ran in, the newest job its entries name. The newest job any entry names is the job
// a stage now running runs in before an entry stands under it (docs/web.md, the TODO modal's work order steps).
interface StageReview {
  rejections: ReadonlyMap<number, number>;
  jobs: ReadonlyMap<number, number>;
  newestJob: number | null;
  // Every entry of the review, in the order it was written, which holds when each of a job's turns reported.
  marks: readonly TodoReview[];
}

const NO_REVIEW: StageReview = { rejections: new Map(), jobs: new Map(), newestJob: null, marks: [] };

// A review that cannot be read says nothing, since the order stands without it.
async function reviewByStage(todoId: number): Promise<StageReview> {
  let marks: TodoReview[];

  try {
    marks = await readTodoReviews(todoId);
  } catch {
    return NO_REVIEW;
  }

  const rejections = new Map<number, number>();
  const jobs = new Map<number, number>();
  let newestJob: number | null = null;

  // The entries come in the order they were written, so a later one names a newer job.
  for (const entry of marks) {
    if (entry.kind === "rejection" && entry.stage !== null) rejections.set(entry.stage, (rejections.get(entry.stage) ?? 0) + 1);
    if (entry.job === null) continue;
    if (entry.stage !== null) jobs.set(entry.stage, entry.job);
    newestJob = entry.job;
  }

  return { rejections, jobs, newestJob, marks };
}

// The part of its job's log one stage's own lines stand in. A job moves through its stages one turn at a time and
// reports at the end of each turn, so the reports written under one job, in the order they were written, are where
// that job's log falls into stages. A stage's lines open where the report before its own landed — the entry naming
// the job started where its turn was the job's first — and close where its own landed. Its side closes nowhere while
// the stage is the turn the job stands in, and opens nowhere where the review entered no moment for the job, which
// leaves the job's whole log (docs/web.md, 「The co-work step dialog」).
function logStretchOf(marks: readonly TodoReview[], stage: number, jobId: number, running: boolean): LogStretch {
  const reports = marks.filter((one) => one.job === jobId && one.kind === "report");
  const own = reports.findLastIndex((one) => one.stage === stage);
  const started = marks.find((one) => one.job === jobId && one.kind === "opened");
  const edge = own < 0 ? reports.at(-1) : reports[own - 1];

  return { from: (edge ?? started)?.at ?? null, to: own < 0 || running ? null : reports[own]!.at };
}

/** One item's work order as bmo-job reads it, or null where there is no such item. */
export async function readWorkOrder(todoId: number): Promise<WorkOrder | null> {
  try {
    const [order, tasks, review] = await Promise.all([
      jobCall(job().GET("/items/{itemId}/work-order", { params: { path: { itemId: todoId } } })),
      jobCall(job().GET("/items/{itemId}/work-order/tasks", { params: { path: { itemId: todoId } } })),
      reviewByStage(todoId)
    ]);

    return orderOf(order, tasks.items, review);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;
    throw error;
  }
}

// The order with the end of every task that has one. The fixed order carries no task's end, so every task stands
// with none (docs/boundary.md, 「Gaps the console meets」).
export function workOrderView(order: WorkOrder): WorkOrderView {
  return { ...order, ended: {} };
}
