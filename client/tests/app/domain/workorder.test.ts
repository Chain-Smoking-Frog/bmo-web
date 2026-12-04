import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { receivedWord } from "../../../apps/web/app/domain/received-word";
import { stepLook } from "../../../apps/web/app/domain/stepper";
import { countText } from "../../../apps/web/app/domain/numbers";
import { tokenText } from "../../../apps/web/app/domain/usage";
import {
  figuresTokensText,
  itemFiguresLines,
  figuresToolsText,
  orderSpan,
  planBundles,
  phaseName,
  readBuilderResult,
  stageFiguresText,
  stageFiguresTip,
  stageTokenTally,
  stepHeading,
  stepModelLine,
  stepPlace,
  stepRoles,
  stepSeconds,
  stepState,
  taskCounts,
  taskHeading,
  taskLabel,
  taskLogOf,
  taskModelLine,
  taskPlace,
  taskSeconds,
  taskStateIcon,
  taskTitle,
  taskVerbs,
  workStages,
  workSteps
} from "../../../apps/web/app/domain/workorder";

import { spanClock } from "bmo-ui/app/domain/time";

import type { Stage } from "../../../apps/web/app/domain/stepper";
import type { ItemFigures, StageFigures, WorkTask, WorkOrderView } from "../../../apps/web/shared/types";
import KO from "../../fixtures/app/domain/workorder.test.ko.json";

const task = (over: Partial<WorkTask> = {}): WorkTask =>
  ({
    id: "stage-0-0",
    role: "scout",
    model: "claude-haiku-4-5-20251001",
    agent: null,
    instruction: KO.line_35,
    state: "done",
    attempt: 1,
    ...over
  }) as WorkTask;

// One task is one item of two lines. The first says what became of it, who ran it and what it is
// called; the second says what it ran on and where it stands among the tasks beside it. The name
// and the state used to stand apart — a group heading above, a state line below — and four branches
// of one stage were then four lines saying the same three words.
describe("a task's first line", () => {
  test("says what became of it, which role ran it and what the plan called it", () => {
    expect(taskHeading(wording, task({ title: "Adversarially verify acceptance" }))).toBe(KO.line_47);
  });

  test("takes the name of the group it stands in where the plan named nothing", () => {
    expect(taskHeading(wording, task(), KO.line_51)).toBe(KO.line_51_2);
    expect(taskTitle(task({ title: "  " }), KO.line_52)).toBe(KO.line_52);
    expect(taskTitle(task({ title: "Trace the road" }), KO.line_53)).toBe("Trace the road");
  });

  test("stops at the role where there is neither", () => {
    expect(taskHeading(wording, task())).toBe(KO.line_57);
  });

  test("is nothing at all where no task is open", () => {
    expect(taskHeading(wording, null)).toBe("");
    expect(taskModelLine(wording, null)).toBe("");
  });

  test("names every state a task can be in", () => {
    expect(wording(taskLabel.pending)).toBe(KO.line_66);
    expect(wording(taskLabel.running)).toBe(KO.line_67);
    expect(wording(taskLabel.done)).toBe(KO.line_68);
    expect(wording(taskLabel.failed)).toBe(KO.line_69);
    expect(wording(taskLabel.skipped)).toBe(wording("todo.label.task_skipped"));
    expect(taskHeading(wording, task({ state: "skipped" }))).toStartWith(KO.line_71);
    expect(taskHeading(wording, task({ state: "failed" }))).toStartWith(KO.line_72);
  });
});

describe("a task's second line", () => {
  test("says the provider and model it ran on", () => {
    expect(taskModelLine(wording, task())).toBe("CC/CH45");
    // A place with room names it whole.
    expect(taskModelLine(wording, task(), true)).toBe("claude-haiku-4-5-20251001");
  });

  test("a task that fell to another road names that road alone, short, and whole for its tooltip", () => {
    const fallen = task({ model: "claude-code::claude-opus-5-5", ranOn: { provider: "deepseek", model: "deepseek-v4-pro", changed: true } });
    const settled = task({ model: "auto", ranOn: { provider: "claude-code", model: "claude-opus-5-5", changed: false } });

    expect(taskModelLine(wording, fallen)).toBe("DS/DSPv4");
    expect(taskModelLine(wording, fallen, true)).toBe("deepseek/deepseek-v4-pro");
    expect(taskModelLine(wording, settled)).toBe("CC/CO55");
    expect(taskModelLine(wording, settled, true)).toBe("claude-code/claude-opus-5-5");
  });

  test("wears no number on its first round, and wears one after that", () => {
    expect(taskModelLine(wording, task({ attempt: 1 }))).not.toContain(KO.line_94);
    expect(taskModelLine(wording, task({ attempt: 2 }))).toBe(KO.line_95);
  });

  // A model name ending in digits and a place beginning with one read as a single number where
  // nothing but a space divides them, so the place is its own piece and the screen sets it apart.
  test("says where the task stands among the tasks of its group, apart from the model", () => {
    expect(taskPlace(1, 4)).toBe("1 / 4");
    expect(taskModelLine(wording, task({ attempt: 3 }))).toBe(KO.line_102);
    // The round follows the model as its own piece, and a task on its first round wears none of it.
    expect(taskModelLine(wording, task({ attempt: 2 }))).toBe(wording("todo.label.model_round", { model: "CC/CH45", n: 2 }));
    expect(taskModelLine(wording, task())).toBe("CC/CH45");
  });

  test("says no place for a task standing alone, since 1 / 1 is not a place", () => {
    expect(taskPlace(1, 1)).toBe("");
    expect(taskPlace(1, 0)).toBe("");
  });
});

describe("the mark a state wears", () => {
  test("is its own for each state", () => {
    const marks = (["pending", "running", "done", "failed", "skipped"] as const).map(state => taskStateIcon(state));

    expect(new Set(marks).size).toBe(5);
    expect(taskStateIcon("skipped")).not.toBe(taskStateIcon("done"));
    expect(marks.every(mark => mark.startsWith("i-material-symbols-"))).toBe(true);
  });

  test("falls back to the waiting one where there is no task", () => {
    expect(taskStateIcon(undefined)).toBe(taskStateIcon("pending"));
  });
});

describe("the verbs a task's dialog offers", () => {
  const actions = (over: Partial<WorkTask>, status: "draft" | "active" | "paused" | "done") => taskVerbs(wording, task(over), status).map(verb => verb.action);

  test("a waiting or failed task under way can be edited and skipped, and a failed one run again", () => {
    expect(actions({ state: "pending" }, "active")).toEqual(["edit", "skip"]);
    expect(actions({ state: "failed" }, "paused")).toEqual(["edit", "skip", "rerun"]);
  });

  test("a running task offers the skip alone, which the bot refuses for a builder", () => {
    expect(actions({ state: "running" }, "active")).toEqual(["skip"]);
  });

  test("a skipped task is restored, edited or run again, and never skipped twice", () => {
    expect(actions({ state: "skipped" }, "active")).toEqual(["edit", "restore", "rerun"]);
    expect(actions({ state: "skipped" }, "done")).toEqual(["restore"]);
  });

  test("a done task can be relabelled skipped on a finished order too, and run again only while under way", () => {
    expect(actions({ state: "done" }, "active")).toEqual(["skip", "rerun"]);
    expect(actions({ state: "done" }, "done")).toEqual(["skip"]);
  });

  test("a draft offers nothing", () => {
    expect(actions({ state: "pending" }, "draft")).toEqual([]);
  });
});

describe("the progress line's counts", () => {
  test("keep done and skipped apart", () => {
    expect(taskCounts([task(), task({ state: "skipped" }), task({ state: "skipped" }), task({ state: "pending" })])).toEqual({ done: 1, skipped: 2, total: 4 });
  });
});

describe("the steps of an order", () => {
  const vote = (id: string, state: WorkTask["state"], startedAt: number | null, title: string) =>
    task({ id, role: "screener", state, startedAt, jobId: startedAt === null ? null : Number(id.slice(-1)) + 10, title });

  const order = (over: Partial<WorkOrderView> = {}): WorkOrderView =>
    ({
      status: "active",
      history: [task({ id: "plan-1", role: "builder", model: "claude-code::claude-opus-5", startedAt: 1_000_000, title: "Plan" })],
      stages: [
        {
          title: "Screen the root-cause claims",
          tasks: [vote("stage-0-0", "done", 1_100_000, "First vote"), vote("stage-0-1", "done", 1_100_000, "Second vote"), vote("stage-0-2", "running", 1_101_000, "Third vote")]
        },
        { title: "Build it", tasks: [task({ id: "stage-1-0", role: "builder", state: "pending", startedAt: null })] }
      ],
      tasks: [],
      control: null,
      ended: { "plan-1": 1_090, "stage-0-0": 1_160, "stage-0-1": 1_170 },
      ...over
    }) as WorkOrderView;

  test("a stage of several tasks is one step, named by its stage and listed in the order the steps ran", () => {
    const steps = workSteps(wording, order());

    expect(steps.map((step) => step.title)).toEqual(["Plan", "Screen the root-cause claims", "Build it"]);
    expect(steps[1]!.tasks).toHaveLength(3);
  });

  test("a step not begun keeps its place after the ones that have", () => {
    const started = order({
      stages: [
        { title: "Later", tasks: [task({ id: "stage-0-0", state: "pending", startedAt: null })] },
        { title: "Earlier", tasks: [task({ id: "stage-1-0", state: "done", startedAt: 1_050_000 })] }
      ]
    });

    expect(workSteps(wording, started).map((step) => step.title)).toEqual(["Plan", "Earlier", "Later"]);
  });

  test("reads as its state, its kind, its roles and its title, then its model, its place and its time", () => {
    const stage = workSteps(wording, order())[1]!;

    expect(stepHeading(wording, stage)).toBe([wording("todo.label.task_running"), wording("todo.label.step_investigate"), "screener", "Screen the root-cause claims"].join(" · "));
    expect(stepModelLine(wording, stage)).toBe("CC/CH45");
    expect(stepPlace(stage)).toBe("2/3 66%");
    expect(stepRoles(stage)).toBe("screener");
    expect(stepSeconds(stage, 1_200)).toBe(100);
  });

  test("a stage mixing roles names each of them once", () => {
    const mixed = workSteps(wording, order({ stages: [{ title: "Look", tasks: [task({ id: "a", role: "scout" }), task({ id: "b", role: "verifier" }), task({ id: "c", role: "scout" })] }] }));

    expect(stepHeading(wording, mixed.find((step) => step.title === "Look")!)).toBe([wording("todo.label.task_done"), wording("todo.label.step_investigate"), "scout", "verifier", "Look"].join(" · "));
  });

  test("a design step wears the name of its kind, and a step of the order's own is numbered among those steps alone", () => {
    const named = workSteps(
      wording,
      order({
        history: [
          task({ id: "plan", role: "builder", startedAt: 1_000_000 }),
          task({ id: "synthesis", role: "builder", startedAt: 1_200_000 }),
          task({ id: "final-1", role: "builder", startedAt: 1_500_000 })
        ],
        stages: [
          { title: "Find", kind: "investigate", tasks: [task({ id: "stage-0-0", startedAt: 1_100_000 })] },
          { title: "Check", kind: "review", tasks: [task({ id: "stage-1-0", startedAt: 1_150_000 })] }
        ],
        tasks: [task({ id: "build-0", role: "builder", startedAt: 1_300_000 }), task({ id: "build-1", role: "builder", startedAt: 1_400_000 })],
        control: task({ id: "final", role: "builder", state: "pending", startedAt: null })
      })
    );

    expect(named.map((step) => step.name)).toEqual([
      wording("todo.label.step_plan"),
      wording("todo.label.step_investigate"),
      wording("todo.label.step_review"),
      wording("todo.label.step_synthesis"),
      wording("todo.label.step_stage_place", { n: 1, of: 2 }),
      wording("todo.label.step_stage_place", { n: 2, of: 2 }),
      wording("todo.label.step_final"),
      wording("todo.label.step_final")
    ]);
  });

  test("the order's line names the step it is at", () => {
    expect(phaseName(wording, order({ phase: "planning" }))).toBe(wording("todo.label.step_plan"));
    expect(phaseName(wording, order({ phase: "research", stage: 1, stages: [{ title: "Find", kind: "investigate", tasks: [] }, { title: "Check", kind: "review", tasks: [] }] }))).toBe(wording("todo.label.step_review"));
    expect(phaseName(wording, order({ phase: "synthesis" }))).toBe(wording("todo.label.step_synthesis"));
    expect(phaseName(wording, order({ phase: "implementation" }))).toBe(wording("todo.label.step_stage"));
    expect(phaseName(wording, order({ phase: "finalization" }))).toBe(wording("todo.label.step_final"));
  });

  test("a lone task's step reads as that task does and stands no place", () => {
    const plan = workSteps(wording, order())[0]!;

    expect(stepModelLine(wording, plan)).toBe("CC/CO5");
    expect(stepPlace(plan)).toBe("");
    expect(stepSeconds(plan, 5_000)).toBe(90);
  });

  test("a step's state follows its tasks", () => {
    expect(stepState([task({ state: "done" }), task({ state: "failed" })])).toBe("failed");
    expect(stepState([task({ state: "skipped" }), task({ state: "skipped" })])).toBe("skipped");
    expect(stepState([task({ state: "done" }), task({ state: "skipped" })])).toBe("done");
    expect(stepState([task({ state: "pending" }), task({ state: "pending" })])).toBe("pending");
    expect(stepState([task({ state: "done" }), task({ state: "pending" })])).toBe("running");
  });

  test("a step whose end the archive does not hold says no time", () => {
    const lost = workSteps(wording, order({ ended: {} }))[0]!;

    expect(stepSeconds(lost, 5_000)).toBeNull();
  });

  test("a task's own time needs both its ends", () => {
    expect(taskSeconds(task({ id: "plan-1", startedAt: 1_000_000 }), { "plan-1": 1_090 })).toBe(90);
    expect(taskSeconds(task({ id: "plan-1", startedAt: null }), { "plan-1": 1_090 })).toBeNull();
  });

  test("the whole work stands from the first start to the last end, and counts only what ran", () => {
    const steps = workSteps(wording, order());

    // The plan ran 1_000 to 1_090 and the stage 1_100 to now; the ten seconds between them ran
    // nothing and are counted for nothing.
    expect(orderSpan(steps, "active", 1_300)).toEqual({ start: 1_000, end: null, seconds: 290 });

    const finished = workSteps(wording, order({ status: "done", stages: [], ended: { "plan-1": 1_090 } }));

    expect(orderSpan(finished, "done", 9_999)).toEqual({ start: 1_000, end: 1_090, seconds: 90 });
    expect(orderSpan([], "draft", 1)).toBeNull();
  });

  // What #285 read as 161 hours: a plan on one day, the rest of the order a week later, and the
  // week between them standing paused with nothing running.
  test("an order paused for a week counts the running and not the standing", () => {
    const week = 7 * 24 * 60 * 60;
    const paused = order({
      status: "done",
      history: [task({ id: "plan-1", role: "builder", startedAt: 1_000_000, title: "Plan" })],
      stages: [{ title: "Later", tasks: [task({ id: "stage-0-0", startedAt: (1_000 + week) * 1_000 })] }],
      ended: { "plan-1": 1_060, "stage-0-0": 1_000 + week + 120 }
    });
    const span = orderSpan(workSteps(wording, paused), "done", 9_999_999)!;

    expect(span.start).toBe(1_000);
    expect(span.end).toBe(1_000 + week + 120);
    expect(span.seconds).toBe(180);
  });

  // A branch of a stage rerun days later makes that one step span the days, so a step is counted
  // the same way the order is.
  test("a step counts its own runs merged, not the stretch its tasks are spread over", () => {
    const rerun = order({
      stages: [{
        title: "Screen",
        tasks: [vote("stage-0-0", "done", 1_100_000, "First"), vote("stage-0-1", "done", 1_100_000, "Second"), vote("stage-0-2", "done", 900_000_000, "Rerun")]
      }],
      ended: { "stage-0-0": 1_160, "stage-0-1": 1_170, "stage-0-2": 900_030 }
    });
    const step = workSteps(wording, rerun).find((one) => one.title === "Screen")!;

    expect(step.start).toBe(1_100);
    expect(stepSeconds(step, 1_000_000_000)).toBe(100);
  });

  // A step carries its tasks' runs, which is what jobs/jobs/work-time.ts then counts.
  test("a step carries a run for each task that ran and none for the rest", () => {
    const steps = workSteps(wording, order());

    expect(steps[0]!.runs).toEqual([{ from: 1_000, to: 1_090 }]);
    expect(steps[1]!.runs).toEqual([{ from: 1_100, to: 1_160 }, { from: 1_100, to: 1_170 }, { from: 1_101, to: null }]);
    expect(steps[2]!.runs).toEqual([]);
  });
});

describe("a builder turn's answer", () => {
  test("lays a plan out as steps and their tasks", () => {
    const plan = readBuilderResult('```json\n{"stages":[{"title":"Survey","tasks":[{"title":"Map","role":"scout","model":null,"instruction":"Find it"}]}]}\n```');

    expect(plan).toEqual({ kind: "plan", stages: [{ title: "Survey", tasks: [{ title: "Map", role: "scout", model: "", instruction: "Find it" }] }] });
  });

  test("lays a list of things to build out as tasks", () => {
    expect(readBuilderResult('{"tasks":[{"title":"Commit","instruction":"Do it"},"Plain"]}')).toEqual({
      kind: "tasks",
      tasks: [
        { title: "Commit", role: "", model: "", instruction: "Do it" },
        { title: "", role: "", model: "", instruction: "Plain" }
      ]
    });
  });

  test("lays any other JSON out as its fields, and leaves prose alone", () => {
    expect(readBuilderResult('{"result":"done","verification":{"typecheck":"pass","tests":[1,2]}}')).toEqual({
      kind: "fields",
      fields: [
        { label: "result", value: "done", depth: 0 },
        { label: "verification", value: "", depth: 0 },
        { label: "typecheck", value: "pass", depth: 1 },
        { label: "tests", value: "", depth: 1 },
        { label: "1", value: "1", depth: 2 },
        { label: "2", value: "2", depth: 2 }
      ]
    });
    expect(readBuilderResult("Done. {not json}")).toBeNull();
    expect(readBuilderResult("{broken")).toBeNull();
    expect(readBuilderResult(null)).toBeNull();
  });
});

// Where one task's log stands in the work view: the co-work step dialog opens there, keeps the lines to the
// stretch the item's review says the task left, and says a step the work has not come to has no log at all.
describe("where a task's log stands", () => {
  test("at its job, kept to the stretch the review says its stage left", () => {
    expect(taskLogOf(task({ jobId: 12, logStretch: { from: 900, to: 1_200 } }))).toEqual({ place: { job: 12, from: 900, to: 1_200 }, only: null, notStarted: false });
  });

  test("with an open side where the review knows only where the stage began, or only where it ended", () => {
    expect(taskLogOf(task({ jobId: 12, logStretch: { from: 900, to: null } }))).toEqual({ place: { job: 12, from: 900, to: null }, only: null, notStarted: false });
    expect(taskLogOf(task({ jobId: 12, logStretch: { from: null, to: 1_200 } }))).toEqual({ place: { job: 12, from: null, to: 1_200 }, only: null, notStarted: false });
  });

  test("at its job whole where the review says nothing of when its turns stood", () => {
    expect(taskLogOf(task({ jobId: 12, logStretch: { from: null, to: null } }))).toEqual({ place: { job: 12, from: null, to: null }, only: null, notStarted: false });
    expect(taskLogOf(task({ jobId: 12 }))).toEqual({ place: { job: 12 }, only: null, notStarted: false });
  });

  test("at the run the bot named where no job reached the task, kept to that name", () => {
    expect(taskLogOf(task({ jobId: null, unit: "unit-a" }))).toEqual({ place: { run: "unit-a" }, only: "unit-a", notStarted: false });
  });

  test("nowhere at all, and said to have not started, for a step the work has not come to", () => {
    expect(taskLogOf(task({ state: "pending", jobId: null, unit: null }))).toEqual({ place: null, only: null, notStarted: true });
  });

  test("unplaced rather than called unstarted for a running task no job has been named for", () => {
    expect(taskLogOf(task({ state: "running", jobId: null, unit: null }))).toEqual({ place: null, only: null, notStarted: false });
  });

  test("and nowhere for no task at all", () => {
    expect(taskLogOf(null)).toEqual({ place: null, only: null, notStarted: false });
  });
});

// A task's state is what the bot that runs the order answers, so a state the console has no word for
// is a thing that happens rather than a fault of the screen: the task still stands, under the name it
// arrived with and under the console's uncertain mark (docs/web.md, the TODO panel's section).
describe("a task state the console has no word for", () => {
  const unheard = "unheard-of" as WorkTask["state"];

  test("stands under its own name in the task's first line, and its table answers it the same way", () => {
    expect(taskHeading(wording, task({ state: unheard }))).toStartWith("unheard-of");
    expect(receivedWord(wording, taskLabel, unheard)).toBe("unheard-of");
  });

  test("wears the mark of a step the console cannot place, rather than nothing at all", () => {
    expect(taskStateIcon(unheard)).toBe(stepLook("unended").icon);
  });

  test("leaves every state the order answers today standing under its own word", () => {
    expect(receivedWord(wording, taskLabel, "pending")).toBe(wording(taskLabel.pending));
    expect(receivedWord(wording, taskLabel, "failed")).toBe(wording(taskLabel.failed));
  });
});

// The plan as the examinations cut it: a bundle ends at the step the supervisor examines, the next opens behind it,
// and one place in the plan whole is the next place the change is looked at (bmo-job's docs/api.md,
// 「Work orders and tasks」). The console reads the marks as the plan wrote them and asks nothing of them.
describe("the plan's bundles", () => {
  const line = (id: string, over: Partial<WorkTask> = {}) => task({ id, state: "pending", examined: false, repository: null, ...over });

  test("closes a bundle at the step that is examined and opens the next behind it", () => {
    const bundles = planBundles([
      line("1", { state: "done", examined: true }),
      line("2"),
      line("3", { examined: true }),
      line("4")
    ]);

    expect(bundles.map((bundle) => [bundle.steps.map((one) => one.id), bundle.examines])).toEqual([[["1"], true], [["2", "3"], true], [["4"], false]]);
  });

  test("marks the next place the work is examined, the first examined step at or after the one the work stands in", () => {
    const bundles = planBundles([
      line("1", { state: "done", examined: true }),
      line("2", { state: "running" }),
      line("3", { examined: true }),
      line("4", { examined: true })
    ]);

    expect(bundles.flatMap((bundle) => bundle.steps).filter((one) => one.nextExamination).map((one) => one.id)).toEqual(["3"]);
  });

  test("leaves a plan whose work has all been done or passed standing with no place up next, however many steps examine", () => {
    const bundles = planBundles([line("1", { state: "skipped", examined: true }), line("2", { state: "done", examined: true })]);

    expect(bundles.flatMap((bundle) => bundle.steps).some((one) => one.nextExamination)).toBe(false);
  });

  test("carries each step's repository and examination mark as the plan wrote them, and says nothing of a plan of no steps", () => {
    expect(planBundles([])).toEqual([]);
    expect(planBundles([line("1", { repository: "bmo-web", examined: true })])[0]!.steps[0]).toMatchObject({ id: "1", repository: "bmo-web", examined: true });
  });
});


// The stage figures the runs of an item answer (docs/web.md, 「The progress stepper」): each step carries the
// figures of the stage its tasks stand at, a running stage counts its seconds on from the reading, and what no
// run reported reads as a dash rather than nought.
describe("the stage figures on a step's line", () => {
  const figures: ItemFigures = {
    stages: [
      { stage: 1, runs: 2, figures: { seconds: 100, tools: 4, spent: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 1, cacheWriteTokens: 1 } } },
      { stage: 2, runs: 1, figures: { seconds: 45, tools: 2, spent: { inputTokens: 20, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 } } }
    ],
    total: { seconds: 145, tools: 6, spent: { inputTokens: 30, outputTokens: 15, cacheReadTokens: 1, cacheWriteTokens: 1 } },
    unstaged: null,
    running: { stage: 2, from: 900 },
    readAt: 940
  };

  const order = (over: Partial<WorkOrderView> = {}): WorkOrderView =>
    ({
      status: "active",
      history: [],
      stages: [
        { title: "First", tasks: [task({ id: "stage-0-0", state: "done", startedAt: 1_000_000, stage: 1 })] },
        { title: "Second", tasks: [task({ id: "stage-1-0", state: "running", startedAt: null, stage: 2 })] },
        { title: "Third", tasks: [task({ id: "stage-2-0", state: "pending", startedAt: null, stage: 3 })] }
      ],
      tasks: [],
      control: null,
      ended: { "stage-0-0": 1_060 },
      ...over
    }) as WorkOrderView;

  test("each step carries its stage's figures; a running stage with no time of its own counts on from the read", () => {
    const ended = order().ended ?? {};
    const stages = workStages(wording, workSteps(wording, order()), ended, 1_000, figures);

    expect(stages.map((one) => one.figures?.seconds ?? null)).toEqual([100, 45, null]);
    // The step whose own run reaches stands its own time; the running one, whose turn the order has no start
    // for, counts the stage's stored seconds on from the reading; the step not begun carries neither.
    expect(stages.map((one) => one.seconds)).toEqual([60, 45 + (1_000 - 940), null]);
    expect(stages.map((one) => one.runningFrom)).toEqual([null, 900, null]);
    expect(stages[2]!.figures).toBeNull();
  });

  test("a settled stage the read runs name none of has no record; a running or unbegun one does not say so", () => {
    const settled = order({
      stages: [
        { title: "First", tasks: [task({ id: "stage-0-0", state: "done", startedAt: null, stage: 1 })] },
        { title: "Second", tasks: [task({ id: "stage-1-0", state: "failed", startedAt: null, stage: 2 })] },
        { title: "Third", tasks: [task({ id: "stage-2-0", state: "running", startedAt: null, stage: 3 })] },
        { title: "Fourth", tasks: [task({ id: "stage-3-0", state: "skipped", startedAt: null, stage: 4 })] },
        { title: "Fifth", tasks: [task({ id: "stage-4-0", state: "pending", startedAt: null, stage: 5 })] }
      ] as WorkOrderView["stages"]
    });
    const unstamped: ItemFigures = { ...figures, stages: [], running: null };
    const stages = workStages(wording, workSteps(wording, settled), {}, 1_000, unstamped);

    expect(stages.map((one) => one.unrecorded)).toEqual([true, true, false, false, false]);
    expect(stages.map((one) => one.figures)).toEqual([null, null, null, null, null]);
    expect(stageFiguresText(wording, stages[0]!)).toBe(wording("common.label.no_record"));
    expect(stageFiguresText(wording, stages[4]!)).toBe("");
    // A stage the runs do name is recorded, whatever its state.
    expect(workStages(wording, workSteps(wording, settled), {}, 1_000, figures).map((one) => one.unrecorded)).toEqual([false, false, false, false, false]);
  });

  test("the whole counts on with the clock, and says nothing more where every run falls to a stage shown", () => {
    const lines = itemFiguresLines(wording, figures, workSteps(wording, order()), 1_000);

    expect(lines.whole).toBe(
      [wording("todo.label.figures_total"), spanClock(wording, 145 + 60), wording("todo.label.step_tokens", { tokens: tokenText(47) }), wording("agents.label.job_tools", { n: countText(6) })].join(" · ")
    );
    expect(lines.rest).toBe("");
    expect(itemFiguresLines(wording, null, workSteps(wording, order()), 1_000)).toEqual({ whole: "", rest: "" });
  });

  test("what of the whole no stage shown holds is said under it: the runs naming none and a stage off the plan", () => {
    const apart: ItemFigures = {
      stages: [...figures.stages, { stage: 9, runs: 1, figures: { seconds: 30, tools: 2, spent: null } }],
      total: { seconds: 275, tools: 9, spent: { inputTokens: 130, outputTokens: 15, cacheReadTokens: 1, cacheWriteTokens: 1 } },
      unstaged: { runs: 3, figures: { seconds: 100, tools: 1, spent: { inputTokens: 100, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null } } },
      running: { stage: null, from: 900 },
      readAt: 940
    };
    const lines = itemFiguresLines(wording, apart, workSteps(wording, order()), 1_000);

    // Four runs, the unstaged ones' and the off-plan stage's together, the turn going now among them counting on.
    expect(lines.rest).toBe(
      [wording("todo.label.figures_unstaged", { n: countText(4) }), spanClock(wording, 100 + 30 + 60), wording("todo.label.step_tokens", { tokens: tokenText(100) }), wording("agents.label.job_tools", { n: countText(3) })].join(" · ")
    );
    // The turn going now on a stage shown counts on in the whole alone.
    const shownRunning = itemFiguresLines(wording, { ...apart, running: { stage: 2, from: 900 } }, workSteps(wording, order()), 1_000);

    expect(shownRunning.rest.split(" · ")[1]).toBe(spanClock(wording, 130));
  });

  test("where the item's runs were not read, no stage carries figures and none counts on", () => {
    const stages = workStages(wording, workSteps(wording, order()), {}, 1_000);

    expect(stages.map((one) => [one.figures, one.unrecorded, one.runningFrom])).toEqual([
      [null, false, null],
      [null, false, null],
      [null, false, null]
    ]);
  });
});

describe("the figures line and the whole behind it", () => {
  const stage = (figures: StageFigures | null): Stage => ({
    key: "s",
    state: "done",
    stateLabel: "done",
    title: "t",
    owner: "",
    model: "",
    seconds: null,
    rejections: 0,
    figures,
    unrecorded: false,
    runningFrom: null,
    subs: []
  });

  const full: StageFigures = { seconds: 120, tools: 7, spent: { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 200, cacheWriteTokens: 20 } };

  test("the tokens stand whole and the calls beside them, each a dash where no run reported it", () => {
    expect(figuresTokensText(wording, full.spent)).toBe(wording("todo.label.step_tokens", { tokens: tokenText(1720) }));
    expect(figuresTokensText(wording, null)).toBe("—");
    expect(figuresToolsText(wording, 7)).toBe(wording("agents.label.job_tools", { n: countText(7) }));
    expect(figuresToolsText(wording, null)).toBe("—");
    expect(stageFiguresText(wording, stage(full))).toBe(`${wording("todo.label.step_tokens", { tokens: tokenText(1720) })} · ${wording("agents.label.job_tools", { n: countText(7) })}`);
    expect(stageFiguresText(wording, stage({ seconds: 30, tools: null, spent: null }))).toBe("— · —");
    expect(stageFiguresText(wording, stage(null))).toBe("");
  });

  test("the tokens stand apart as the kinds and the whole they divide, where some run reported tokens", () => {
    expect(stageTokenTally(stage(full))).toEqual({ ...full.spent!, tokens: 1720 });

    const one_kind = { inputTokens: 10, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null };

    expect(stageTokenTally(stage({ seconds: 30, tools: null, spent: one_kind }))).toEqual({ ...one_kind, tokens: 10 });
    expect(stageTokenTally(stage({ seconds: 30, tools: 3, spent: null }))).toBeNull();
    expect(stageTokenTally(stage(null))).toBeNull();
  });

  test("the whole behind the line keeps the span, the tokens whole and the calls, and drops what none reported", () => {
    expect(whole_parts(stageFiguresTip(wording, stage(full)))).toEqual([
      wording("todo.label.step_time", { time: spanClock(wording, 120) }),
      wording("usage.label.total", { tokens: tokenText(1720) }),
      wording("agents.label.job_tools", { n: countText(7) })
    ]);
    expect(whole_parts(stageFiguresTip(wording, stage({ seconds: 30, tools: null, spent: null })))).toEqual([wording("todo.label.step_time", { time: spanClock(wording, 30) })]);
    expect(stageFiguresTip(wording, stage(null))).toBe("");
  });

  const whole_parts = (tip: string): string[] => tip.split(" · ");
});
