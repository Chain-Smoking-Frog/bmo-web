import { wording } from "#shared/wording";

import type { WorkOrder } from "bmo-job-client";
import type { WorkOrderView } from "#shared/types";

interface OrderBody {
  action?: unknown;
  intent?: unknown;
  instruction?: unknown;
  task?: unknown;
  why?: unknown;
}

// A change to one item's work order, made by bmo-job under the order's lock: its words written, the order moved to
// another state, or one of its tasks moved. It answers the order as it now stands, and a refusal is said in the pack's
// words for its code.
export default defineEventHandler(async (event): Promise<WorkOrderView> => {
  await requireUserSession(event);

  const id = requireTodoId(event);
  const body = await readBody<OrderBody>(event);
  const action = typeof body?.action === "string" ? body.action : "";
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";

  if (typeof body?.task === "string" || typeof body?.task === "number") {
    const taskId = Number(body.task);

    if (!Number.isSafeInteger(taskId)) throw fail(400, wording("todo.error.bad_action"));

    const state = action === "skip" ? "skipped" : action === "restore" || action === "rerun" ? "waiting" : null;

    if (state === null) throw fail(400, wording("todo.error.bad_action"));

    await jobCall(job().PATCH("/items/{itemId}/work-order/tasks/{taskId}", {
      params: { path: { itemId: id, taskId } },
      body: { state }
    }));
  } else if (action === "save" || action === "reopen") {
    const purpose = typeof body.intent === "string" ? body.intent.trim() : "";
    const params = { path: { itemId: id } };

    if ((await standingOrder(id)) === null) {
      // An item with no order yet is given one whole, with what was typed as its one step. The plan the console
      // writes here is the whole of what it writes, so the save says the plan is finished with: steps a
      // supervisor adds later are written by the plan's own road, which says the mark as it writes them.
      await jobCall(job().PUT("/items/{itemId}/work-order", {
        params,
        body: { purpose, directive: instruction, steps: [instruction], state: "saved", open: false }
      }));
    } else {
      // A standing order is changed by its words alone and no step is sent, so the plan and what each step holds — the
      // repository it works in, whether its change is examined, whether the plan goes past it — stand as whoever laid
      // them out. The lease fixes the steps and nothing else of the order, so an item already at work keeps its plan
      // and takes the mended words. A save moves a draft up to a standing order; a reopening takes a finished one back
      // to the work it runs again.
      await jobCall(job().PATCH("/items/{itemId}/work-order", {
        params,
        body: { purpose, directive: instruction, state: action === "save" ? "saved" : "running" }
      }));
    }
  } else if (action === "resume" || action === "close") {
    await jobCall(job().PATCH("/items/{itemId}/work-order", {
      params: { path: { itemId: id } },
      body: { state: action === "resume" ? "running" : "done" }
    }));
  } else {
    throw fail(400, wording("todo.error.bad_action"));
  }

  const order = await readWorkOrder(id);

  if (order === null) throw fail(404, wording("todo.error.bad_item_id"));

  return workOrderView(order);
});

// The item's work order as bmo-job reads it, or null where it has none yet. bmo-job answers an item that holds no
// order the way it answers nothing there at all, so only that answer is absence: every other failure of the read goes
// on as a failure, since a write that could not read the plan has no right to lay one down over it.
async function standingOrder(id: number): Promise<WorkOrder | null> {
  try {
    return await jobCall(job().GET("/items/{itemId}/work-order", { params: { path: { itemId: id } } }));
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;

    throw error;
  }
}
