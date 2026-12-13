import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { DeployHoldReleased } from "../../../apps/web/shared/types";

// A queue's holds belong to whoever stood them, and the deployment's hold is only one of them: the first the queues
// carry in name order, the same one the title bar shows. Releasing it names that one hold by its queue and key, so
// a hold another caller put on a queue — the deployment's on another queue, or a second on the same one — stands on.
// What is checked here is that the press lets go that one hold and replaces no queue's holds whole.

const queue = (name: string, holds: Record<string, unknown>[]) => ({ name, state: "open", holds, leasedCount: 0, openCount: 0, changedAt: 0 });

let heldQueues = [
  queue("a", [{ id: 1, actorName: "deploy", reason: "the batch waits", until: null }, { id: 2, actorName: "someone", reason: "another's hold", until: null }]),
  queue("b", [{ id: 7, actorName: "deploy", reason: "the batch waits", until: null }])
];

const job = standIn("JOB", (one) => {
  if (one.method === "GET") return answer({ items: heldQueues, more: false });

  const name = one.path.split("/")[2] ?? "";

  return answer(queue(name, (heldQueues.find((q) => q.name === name)?.holds ?? []).filter((hold) => !one.path.endsWith(`/${hold.id}`))));
});

const handler = await routeOf<DeployHoldReleased>(import("../../../apps/web/server/api/deploy-hold-release.post"));

describe("releasing the deployment's hold", () => {
  test("lets go the one hold the panel shows, by its queue and key, and no other", async () => {
    job.asked.length = 0;

    expect((await asked(handler, {})).answer).toEqual({ ok: true, queue: null });

    expect(job.asked.filter((one) => one.method === "DELETE").map((one) => one.path)).toEqual(["/queues/a/holds/1"]);
    // A hold is added and removed one at a time; the release never hands a queue its holds list whole.
    expect(job.asked.filter((one) => one.method === "PATCH")).toEqual([]);
  });

  test("where no queue is held, it lets go nothing and still answers", async () => {
    const held = heldQueues;
    heldQueues = [queue("a", []), queue("b", [])];
    job.asked.length = 0;

    try {
      expect((await asked(handler, {})).answer).toEqual({ ok: true, queue: null });
      expect(job.asked.filter((one) => one.method === "DELETE")).toEqual([]);
    } finally {
      heldQueues = held;
    }
  });
});
