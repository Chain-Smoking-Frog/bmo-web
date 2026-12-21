import { expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { ItemRuns } from "../../../apps/web/shared/types";

// What the jobs that carried an item say of it (docs/web.md, the TODO modal's state tab and its job record): how many ran
// it and for how long, every one of them, its latest job's line with that job's start and end, the road it answered on
// and the newest plan it laid out of its own, and what the runs those jobs left worked, summed by the stage each
// send worked (docs/web.md, 「The progress stepper」) — nothing of it standing where the ledger answers no stage.

const AT = 1_790_000_000_000;
const SPENT = { inputTokens: 5, outputTokens: 1_200, cacheReadTokens: 80_000, cacheWriteTokens: 900 };

const job = (id: number, itemId: number, startedAt: number, endedAt: number | null, runId: number | null, state = endedAt === null ? "running" : "ended") => ({
  id, itemId, leaseId: 1, holderName: "h", assignmentId: 1, workerName: "worker-a", repositoryName: null, sessionId: null, runId, runName: `run-${id}`,
  state, outcome: null, report: null, tokenCount: 0, startedAt, endedAt,
  usage: endedAt === null ? null : SPENT
});
const plan = (steps: { content: string; status: string }[]) => JSON.stringify({ todos: steps });

// Item 7 ran three times and has ended, its first job stopped; item 8's job, on the same worker, started after them;
// item 9's job still runs. Their checkout is held by no repository any longer, so none names one.
const JOBS = [
  job(0, 7, AT - 50_000, AT - 40_000, 10, "stopped"),
  job(1, 7, AT, AT + 10_000, 11),
  job(2, 7, AT + 100_000, AT + 160_000, 22),
  job(3, 8, AT + 300_000, AT + 310_000, 33),
  job(4, 9, AT + 400_000, null, 44)
];

const agency = standIn("AGENCY", (call) => {
  if (call.path.startsWith("/jobs")) return answer({ items: JOBS, more: false });
  if (call.path.startsWith("/log-lines")) {
    return answer({
      items: [
        { id: 1, kind: "tool", text: plan([{ content: "read", status: "completed" }]) },
        { id: 2, kind: "tool", text: '{"command":"ls"}' },
        { id: 3, kind: "tool-result", text: "out" },
        { id: 4, kind: "tool", text: plan([{ content: "read", status: "completed" }, { content: "build", status: "in_progress" }]) },
        { id: 5, kind: "tool-result", text: "out" },
        { id: 6, kind: "answer", text: JSON.stringify({ kind: "answer", model: JSON.stringify(["deepseek", "deepseek-flash"]) }) }
      ],
      more: false
    });
  }

  if (call.path.startsWith("/runs") && runsReply !== null) return runsReply();

  return answer({ code: "not-found", error: "no route" }, 404);
});

// What the run ledger answers: none until a test gives it rows, which is what an agency that keeps no run
// records for the item, or does not answer them, leaves it.
let runsReply: (() => Response) | null = null;
const handler = await routeOf<ItemRuns>(import("../../../apps/web/server/api/todos/[id]/runs.get"));

test("an ended item keeps its last job's line: its start and end, its tool calls and the agency's own spend", async () => {
  agency.asked.length = 0;

  const read = await asked(handler, { params: { id: "7" } });

  expect(read.answer).toEqual({
    attempts: 3,
    seconds: 80,
    ranOn: { provider: "deepseek", model: "deepseek-flash", changed: false },
    plan: [{ title: "read", state: "done" }, { title: "build", state: "running" }],
    latest: {
      job: 2,
      run: "run-2",
      agent: "worker-a",
      todoId: 7,
      title: null,
      purpose: null,
      startedAt: (AT + 100_000) / 1000,
      finishedAt: (AT + 160_000) / 1000,
      tools: 2,
      models: [],
      spent: SPENT
    },
    jobs: [
      { job: 2, run: "run-2", agent: "worker-a", state: "ended", startedAt: (AT + 100_000) / 1000, finishedAt: (AT + 160_000) / 1000, worked: null, waited: null },
      { job: 1, run: "run-1", agent: "worker-a", state: "ended", startedAt: AT / 1000, finishedAt: (AT + 10_000) / 1000, worked: null, waited: null },
      { job: 0, run: "run-0", agent: "worker-a", state: "stopped", startedAt: (AT - 50_000) / 1000, finishedAt: (AT - 40_000) / 1000, worked: null, waited: null }
    ],
    figures: null
  });
  expect(agency.asked.map((one) => one.path)).toContain("/jobs?itemId=7&limit=50");
  expect(agency.asked.map((one) => one.path)).toContain("/log-lines?jobId=2&after=0&limit=500");
});

test("a running item's last job has no end yet", async () => {
  const read = (await asked(handler, { params: { id: "9" } })).answer;

  expect(read?.latest).toMatchObject({ run: "run-4", startedAt: (AT + 400_000) / 1000, finishedAt: null, tools: 2 });
  expect(read?.jobs.map((one) => [one.state, one.finishedAt])).toEqual([["running", null]]);
});

test("is nothing where no job of the item ran", async () => {
  expect((await asked(handler, { params: { id: "10" } })).answer).toEqual({ attempts: 0, seconds: null, ranOn: null, plan: [], latest: null, jobs: [], figures: null });
});

test("the read sums the runs the item's jobs left into the stage each send worked", async () => {
  runsReply = () =>
    answer({
      items: [
        { id: 50, unitName: "run-3", stage: 1, startedAt: AT + 300_000, endedAt: AT + 310_000, counts: { tools: 3 }, usage: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 } },
        { id: 51, unitName: "run-3", startedAt: AT + 320_000, endedAt: AT + 325_000, counts: { tools: 1 }, usage: null }
      ],
      more: false
    });

  const read = (await asked(handler, { params: { id: "8" } })).answer;

  runsReply = null;

  // The stage row's send counts to stage 1; the row naming no stage counts to the whole and to no stage.
  expect(read?.figures?.stages).toEqual([{ stage: 1, runs: 1, figures: { seconds: 10, tools: 3, spent: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 } } }]);
  expect(read?.figures?.total).toEqual({ seconds: 15, tools: 4, spent: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 } });
  expect(read?.figures?.running).toBeNull();
});
