import { job, jobCall } from "./job";
import { readTodoReviews } from "./todos";

import type { Task, WorkOrder as JobWorkOrder } from "bmo-job-client";
import type { WorkOrder, WorkOrderView, WorkTask } from "#shared/types";

// One item's work order as bmo-job's fixed API reads it (bmo-job's `docs/api.md`, 「Work orders」): its purpose,
// directive, steps and state, and the tasks the steps are broken into. The console's own order carries far more —
// the roads each task ran, what it spent, the round it belongs to — and none of that is part of an item's order,
// so those stand empty (docs/boundary.md, 「Gaps the console meets」).

function taskOf(task: Task, review: StageReview): WorkTask {
  return {
    id: String(task.id),
    title: task.title,
    role: "",
    model: "",
    instruction: task.title,
    state: task.state === "waiting" ? "pending" : task.state === "current" ? "running" : task.state,
    attempt: 1,
    rejections: review.rejections.get(task.stage) ?? 0,
    unit: null,
    jobId: review.jobs.get(task.stage) ?? (task.state === "current" ? review.newestJob : null),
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
}

const NO_REVIEW: StageReview = { rejections: new Map(), jobs: new Map(), newestJob: null };

// A review that cannot be read says nothing, since the order stands without it.
async function reviewByStage(todoId: number): Promise<StageReview> {
  const rejections = new Map<number, number>();
  const jobs = new Map<number, number>();
  let newestJob: number | null = null;

  try {
    // The entries come in the order they were written, so a later one names a newer job.
    for (const entry of await readTodoReviews(todoId)) {
      if (entry.kind === "rejection" && entry.stage !== null) rejections.set(entry.stage, (rejections.get(entry.stage) ?? 0) + 1);
      if (entry.job === null) continue;
      if (entry.stage !== null) jobs.set(entry.stage, entry.job);
      newestJob = entry.job;
    }
  } catch {
    return NO_REVIEW;
  }

  return { rejections, jobs, newestJob };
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
