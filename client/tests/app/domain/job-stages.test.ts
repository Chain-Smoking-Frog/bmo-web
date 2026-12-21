import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { jobStageSteps } from "../../../apps/web/app/domain/job-stages";

import type { JobStage, JobStageSeat } from "../../../apps/web/shared/types";

// The job's own stages as the work view's stepper draws them (docs/web.md, 「The work view」): the kind the plan
// runs the stage under with the plan's sentence beside it, the seat its run took, its time and its sendings-back.

const seat = (over: Partial<JobStageSeat>): JobStageSeat => ({
  key: "investigation",
  role: "scout",
  agent: "agent-a",
  provider: "prov-a",
  model: "model-a",
  taken: true,
  part: null,
  partIndex: null,
  parts: null,
  ...over
});

const stage = (over: Partial<JobStage>): JobStage => ({
  n: 1,
  label: "read the failing tests",
  seat: seat({}),
  state: "done",
  seconds: 120,
  waited: null,
  waiting: false,
  rejections: 0,
  report: null,
  ...over
});

describe("a job's own stages on the work view's stepper", () => {
  test("a stage stands by its kind, the plan's sentence for it, and the agent and model its run took", () => {
    const one = jobStageSteps(wording, [stage({})], 0)[0]!;

    expect(one).toMatchObject({
      key: "job-1",
      state: "done",
      stateLabel: wording("todo.label.state_done"),
      title: `${wording("agents.label.stage_investigation")} · read the failing tests`,
      owner: "agent-a",
      model: "model-a",
      seconds: 120,
      rejections: 0,
      figures: null,
      subs: []
    });
  });

  test("a stage working a part carries its place among the parts, and one going now counts on from the reading", () => {
    const one = jobStageSteps(
      wording,
      [stage({ state: "running", seat: seat({ key: "implementation", part: "mend the parser", partIndex: 2, parts: 3 }) })],
      7
    )[0]!;

    expect(one.state).toBe("running");
    expect(one.stateLabel).toBe(wording("todo.label.state_working"));
    expect(one.title).toBe(`${wording("agents.label.stage_implementation")} 2/3 · read the failing tests`);
    expect(one.seconds).toBe(127);
  });

  test("a wait for an agent going now counts on from the reading, and one over stands still", () => {
    const [going, over] = jobStageSteps(wording, [stage({ state: "running", seconds: null, waited: 30, waiting: true }), stage({ n: 2, waited: 30 })], 7);

    expect([going!.seconds, going!.waited]).toEqual([null, 37]);
    expect([over!.seconds, over!.waited]).toEqual([120, 30]);
  });

  test("a stage that is the only part stands by its kind alone", () => {
    const one = jobStageSteps(wording, [stage({ seat: seat({ key: "implementation", part: "mend the parser", partIndex: 1, parts: 1 }) })], 0)[0]!;

    expect(one.title).toBe(`${wording("agents.label.stage_implementation")} · read the failing tests`);
  });

  test("a stage of a kind the console has no word for stands as the generic stage word, and one with no sentence by nothing else", () => {
    const one = jobStageSteps(wording, [stage({ n: 3, seat: seat({ key: "sentry" }), label: null })], 0)[0]!;

    expect(one.title).toBe(wording("room.label.stage_other"));
    // The seat still speaks who and what it ran on.
    expect([one.owner, one.model]).toEqual(["agent-a", "model-a"]);
  });

  test("a stage the work has not come to waits with no seat and no time", () => {
    const one = jobStageSteps(wording, [stage({ state: "waiting", seat: null, seconds: null })], 0)[0]!;

    expect(one).toMatchObject({
      state: "pending",
      stateLabel: wording("agents.label.stage_state_waiting"),
      owner: "",
      model: "",
      seconds: null
    });
  });

  test("a settled stage counts to the reading and no further, however long the screen has stood open", () => {
    const one = jobStageSteps(wording, [stage({ state: "done", seat: seat({ key: "verification" }) })], 40)[0]!;

    expect(one.title).toBe(`${wording("agents.label.stage_verification")} · read the failing tests`);
    expect(one.seconds).toBe(120);
  });
});
