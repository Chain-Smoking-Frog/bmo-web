import { describe, expect, test } from "bun:test";

import { wording, wordingIn } from "../../../apps/web/shared/wording";

import { setModelRegistrations } from "../../../apps/web/shared/model-short";
import { heldForDeploy, jobGoingOn, jobLogStands, jobRunsNow, waitsForDeploy } from "../../../apps/web/shared/item-place";
import {
  droppedLine,
  itemModel,
  itemFreeAgent,
  freeAgentWords,
  reviewCheckLabel,
  REPORT_KIND_LABELS,
  REVIEW_KIND_LABELS,
  reportsTip,
  itemModelTip,
  boardInOrder,
  sameItemsKept,
  patchedBoard,
  busyBlocks,
  busyKey,
  canDrag,
  canMove,
  canResolve,
  canStop,
  canSwitchNotices,
  heldChip,
  heldLine,
  noticesOffLine,
  mergedLine,
  canTop,
  rowVerbs,
  clampPanelWidth,
  DEFAULT_VIEW,
  doneTail,
  dragBlocked,
  filterCount,
  queueSection,
  canBottom,
  filterLabel,
  isTodoFilter,
  keptDoneLimit,
  nextDoneLimit,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  queueOrder,
  reorderedQueue,
  requesterLine,
  searchTally,
  stateColour,
  stateIcon,
  stateIconClass,
  stateLabel,
  stopDetail,
  stoppedLine,
  deployWaitsLine,
  waitReasonLine,
  testbedLineKey,
  todoSearchFields,
  waitingLine,
  waitingOverdue,
  waitConditionText,
  todoSections,
  todoWaitingSections,
  conditionCount,
  conditionQuery,
  conditionsOf,
  NO_CONDITIONS,
  todoTimeline,
  todoSummary,
  todoFilters,
  unfinishedLabel,
  unfinishedState,
  approvalCells,
  instructionParts,
  jobWaitDetail,
  jobStuckLine,
  jobStuckPieces,
  jobWaitLine,
  jobWaitPieces,
  waitingMoment,
  PLACE_CODES,
  placeFace,
  jobRecordLine,
  readableSource,
} from "../../../apps/web/app/domain/todos";
import { todoModelPlan } from "../../../apps/web/app/domain/todo-models";
import { receivedWord } from "../../../apps/web/app/domain/received-word";
import { placeOf, standingOf } from "../../support/item-place";

import chinese from "../../../apps/web/i18n/locales/zh-CN.yaml";
import english from "../../../apps/web/i18n/locales/en.yaml";
import japanese from "../../../apps/web/i18n/locales/ja.yaml";
import korean from "../../../apps/web/i18n/locales/ko.yaml";

import type { ItemPlace, ItemPlaceState, JobChosenBy, JobWait, RoomSummary, TodoApproval, TodoBoard, TodoItem, TodoReport, TodoSpan, WaitTarget } from "../../../apps/web/shared/types";
import type { PlaceColour, TodoConditions, TodoFilter, TodoSection } from "../../../apps/web/app/domain/todos";

// The owner's own room and a worker, by neutral names.
const OWNER_ID = 1001;
const WORKER = "worker-b";

// The app configuration bmo-ui reads its zone and locales from, as the console sets it, which a test of the
// module alone does not bring with it.
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

// Where the agency says an item stands (its `docs/api.md`, 「item states」). A row's word is read of the fields the
// console wears from that answer, so a test lays down what it is about.
const place = placeOf;

function item(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    title: `Item ${id}`,
    instruction: `Instruction as said (Owner, ...):\n\`\`\`text\nDo item ${id}\n\`\`\``,
    goal: null,
    background: null,
    conversation: [],
    requester: "Owner",
    requesterId: 42,
    chatId: OWNER_ID,
    approved: true, awaitingApproval: false,
    recommended: false,
    done: false,
    worker: null,
    // As bmo-job holds an item raised with no weight of its own: priority 0, standing in the queue by the place it
    // was given. The queue's order is the lowest priority first (a negative one included), then the lowest place, then the lowest number.
    priority: 0,
    position: id,
    status: "waiting",
    model: null,
    agent: null,
    ranOn: null,
    note: null,
    reports: [],
    unfinished: null,
    rejections: 0,
    unfinishedResolvedAt: null,
    unfinishedResolution: null,
    heldAt: null,
    heldReason: null,
    dropReason: null,
    heldKind: null,
    noticesOff: null,
    mergedInto: null,
    mergedAt: null,
    mergedIntoTitle: null,
    mergedFrom: [],
    attempts: 0,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    orderActive: false,
    seconds: null,
    spans: [],
    createdAt: 1_756_800_000,
    doneAt: null,
    // Where the row stands is the agency's one answer: the job service's state alone says as much as it can before
    // the agency is asked, and a test names the place of its own wherever the answer is a job's, a close's or a
    // deployment's.
    place: place(id, standingOf(over)),
    ...over
  };
}

const CHOICES: TodoBoard["choices"] = { workers: [], chats: [], requesters: [] };
const NO_STANDING: TodoBoard["standing"] = { queue: 0, running: 0, deploy: 0, pending: 0, held: 0, merged: 0 };

const board: TodoBoard = {
  queue: [item(1), item(2, { place: place(2, "working"), status: "running (Job #91)" }), item(3)],
  pending: [item(9, { approved: false, awaitingApproval: true, requester: "Heidi", requesterId: 777, chatId: -1002 })],
  held: [], merged: [],
  done: [item(4, { done: true, doneAt: 1_756_900_000, status: "done" })],
  doneTotal: 1, dropped: [], droppedTotal: 0,
  choices: CHOICES,
  standing: { queue: 3, running: 1, deploy: 0, pending: 1, held: 0, merged: 0 },
  paused: false, deployHold: null
};

// The moment the tests are read at, and the moment an item that is reporting was marked done, fixed here so a
// state never reads differently by the clock it is tested at.
const NOW = 1_756_900_000;
const REPORTED = NOW - 60;

// The titles of the sections the board above stands in, and the header's count of a queue with the
// requests waiting on him beside it where there are any.
const SECTION_TITLES = todoFilters().filter((filter) => filter !== "all" && filter !== "dropped").map((filter) => filterLabel(wording, filter));

// The queue as the whole list stands it up: the rows a job goes on for, then the rows that wait, then the rows being deployed.
function queueRows(sections: TodoSection[]): TodoItem[] {
  return ["running", "waiting", "deploying"].flatMap((key) => sections.find((section) => section.key === key)?.items ?? []);
}

function summary(queue: number, pending = 0): string {
  const parts = [wording("todo.label.summary_queue", { n: String(queue) })];

  return (pending > 0 ? [...parts, wording("todo.label.summary_pending", { n: String(pending) })] : parts).join(" · ");
}

const rooms: RoomSummary[] = [
  { chatId: -1002, title: "Charlie Room", agent: null, messageCount: 3, lastMessageAt: null, pinned: false }
];

describe("the panel's sections", () => {
  test("the whole list stands one section for every tab, in the tabs' order, under the tabs' names", () => {
    expect(todoSections(wording, board).map((section) => section.key)).toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "done"]);
    expect(todoSections(wording, board).map((section) => section.label)).toEqual(SECTION_TITLES);
    expect(todoSections(wording, board)[1]?.items.map((entry) => entry.id)).toEqual([1, 3]);
    expect(todoSections(wording, board)[2]?.items.map((entry) => entry.id)).toEqual([2]);
  });

  test("a tab shows what the whole list stands under the section of the same key, and the title is the tab's name", () => {
    const states: ItemPlaceState[] = ["unread", "waiting", "waiting-model", "awaiting-deploy", "starting", "working", "waiting-seat", "reviewing", "closing", "checking-live", "stopping", "deploying"];
    const rowsOf = states.map((state, index) => item(100 + index, { place: place(100 + index, state) }));
    const reporting = item(150, { place: place(150, "reporting"), done: true, doneAt: REPORTED, status: "done" });
    const full: TodoBoard = {
      ...board,
      queue: rowsOf,
      held: [item(160, { place: place(160, "held"), status: "held", heldAt: NOW })],
      merged: [item(161, { place: place(161, "merged") })],
      dropped: [item(162, { place: place(162, "dropped") })],
      done: [reporting, ...board.done],
      standing: { queue: rowsOf.length, running: 6, deploy: 2, pending: 1, held: 1, merged: 1 }
    };
    const whole = todoSections(wording, full, { ...DEFAULT_VIEW, filter: "all" });
    const tabs = todoFilters().filter((filter) => filter !== "all") as TodoSection["key"][];

    expect(whole.map((section) => section.key)).toEqual(tabs.filter((tab) => tab !== "dropped"));

    for (const tab of tabs) {
      const own = todoSections(wording, full, { ...DEFAULT_VIEW, filter: tab });
      const group = tab === "dropped" ? own[0]! : whole.find((section) => section.key === tab)!;

      expect(own.map((section) => section.key)).toEqual([tab]);
      expect(own[0]?.items.map((one) => one.id)).toEqual(group.items.map((one) => one.id));
      expect(group.label).toBe(filterLabel(wording, tab));
      expect(own[0]?.label).toBe(filterLabel(wording, tab));

      const count = filterCount(full, tab);

      if (count !== null) expect(group.items.length).toBe(count);
    }

    expect(whole.find((section) => section.key === "deploying")?.items.map((one) => one.id)).toEqual([111, 103]);
    expect(whole.find((section) => section.key === "waiting")?.items.map((one) => one.id)).toEqual([106, 100, 101, 102]);
    expect(whole.find((section) => section.key === "running")?.items.map((one) => one.id).sort()).toEqual([104, 105, 107, 108, 109, 110, 150]);
  });

  test("the titles stand before the rows do, and only the rows are waited for", () => {
    expect(todoWaitingSections(wording).map((section) => section.label)).toEqual(SECTION_TITLES);
    expect(todoWaitingSections(wording).map((section) => section.rows)).toEqual([1, 3, 1, 1, 2, 2, 3]);
  });

  test("a filter stands the titles it names, and a search reaches what is set aside", () => {
    expect(todoWaitingSections(wording, { ...DEFAULT_VIEW, filter: "pending" }).map((one) => one.key)).toEqual(["pending"]);
    expect(todoWaitingSections(wording, { ...DEFAULT_VIEW, filter: "running" }).map((one) => one.key)).toEqual(["running"]);
    expect(todoWaitingSections(wording, { ...DEFAULT_VIEW, filter: "all" }).map((one) => one.key))
      .toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "done"]);
    expect(todoWaitingSections(wording, { ...DEFAULT_VIEW, filter: "waiting" }, true).map((one) => one.key))
      .toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "dropped", "done"]);
  });

  test("under a condition nothing can be said about which sections will stand, so none is named", () => {
    const conditioned = todoWaitingSections(wording, { ...DEFAULT_VIEW, conditions: { ...NO_CONDITIONS, worker: WORKER } });

    expect(conditioned.map((one) => one.label)).toEqual([null]);
    expect(conditioned[0]?.rows).toBe(4);
  });

  test("a discarded item stands apart from what was done, under its own chip, with the note it was discarded with", () => {
    const discarded = item(7, { done: true, status: "dropped", dropReason: "carried into another list" });
    const withDiscarded: TodoBoard = { ...board, dropped: [discarded], droppedTotal: 1 };

    expect(discarded.place.state).toBe("dropped");
    expect(todoSections(wording, withDiscarded).map((section) => section.key)).toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "done"]);
    expect(todoSections(wording, withDiscarded).find((section) => section.key === "done")?.items.map((one) => one.id)).toEqual([4]);

    const shown = todoSections(wording, withDiscarded, { ...DEFAULT_VIEW, filter: "dropped" });

    expect(shown.map((section) => section.key)).toEqual(["dropped"]);
    expect(shown[0]?.items.map((one) => one.id)).toEqual([7]);
    expect(todoSections(wording, withDiscarded).flatMap((section) => section.items.map((one) => one.id))).not.toContain(7);
    expect(droppedLine(wording, discarded)).toBe(wording("todo.label.dropped_reason", { reason: "carried into another list" }));
    expect(droppedLine(wording, board.done[0]!)).toBeNull();
  });

  test("an empty section says so rather than standing blank", () => {
    const sections = todoSections(wording, { queue: [], pending: [], held: [], merged: [],
    done: [], doneTotal: 0, dropped: [], droppedTotal: 0, choices: CHOICES, standing: NO_STANDING, paused: false, deployHold: null });

    expect(sections.map((section) => section.empty)).toEqual([
      wording("todo.message.section_pending_empty"),
      wording("todo.message.section_waiting_empty"),
      wording("todo.message.section_running_empty"),
      wording("todo.message.section_deploying_empty"),
      wording("todo.message.section_held_empty"),
      wording("todo.message.section_merged_empty"),
      wording("todo.message.section_done_empty")
    ]);
  });

  test("the header counts the queue and says how many wait on him", () => {
    expect(todoSummary(wording, board)).toBe(summary(3, 1));
    expect(todoSummary(wording, { ...board, standing: { ...board.standing, pending: 0 } })).toBe(summary(3));
    // A search or a condition narrows the rows and not the count.
    expect(todoSummary(wording, { ...board, queue: [], pending: [] })).toBe(summary(3, 1));
  });
});

describe("what a row shows", () => {
  test("a running row with no seat says which stage of how many its job stands in", () => {
    const staged = (state: string, stage: string, stages: string) => wording("todo.label.state_stage", { state: wording(state), stage, stages });

    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 3, stages: 5 }) }))).toBe(staged("todo.label.state_working", "3", "5"));
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 1, stages: 2 }) }))).toBe(staged("todo.label.state_working", "1", "2"));
  });

  test("a row holding the stage's seat names it as the item window does, after the state word where the stage is not being worked", () => {
    const seat = (key: string, partIndex: number | null = null, parts: number | null = null) => ({ key, role: null, agent: null, provider: null, model: null, taken: true, part: null, partIndex, parts });
    const jobStageSeats = [seat("investigation"), seat("implementation", 8, 8), seat("fixture-kind"), seat("verification"), seat("implementation", 1, 1), null];
    const row = (state: ItemPlaceState, stage: number) => item(2, { place: place(2, state, { stage, stages: 6 }), jobStageSeats });
    const named = `${wording("agents.label.stage_implementation")} 8/8`;
    const after = (state: string) => wording("todo.label.state_stage_kind_at", { state: wording(state), named });

    expect(stateLabel(wording, row("working", 2))).toBe(named);
    expect(stateLabel(wording, row("working", 1))).toBe(wording("agents.label.stage_investigation"));
    expect(stateLabel(wording, row("working", 3))).toBe(wording("room.label.stage_other"));
    expect(stateLabel(wording, row("working", 4))).toBe(wording("agents.label.stage_verification"));
    expect(stateLabel(wording, row("working", 5))).toBe(wording("agents.label.stage_implementation"));
    expect(stateLabel(wording, row("reviewing", 2))).toBe(after("todo.label.state_reviewing"));
    expect(stateLabel(wording, row("checking-live", 2))).toBe(after("todo.label.state_checking_live"));
    expect(stateLabel(wording, row("working", 6))).toBe(wording("todo.label.state_stage", { state: wording("todo.label.state_working"), stage: "6", stages: "6" }));
  });

  test("a one-stage job and a stage that cannot be read stand the word alone", () => {
    const alone = wording("todo.label.state_working");

    expect(stateLabel(wording, item(2, { place: place(2, "working") }))).toBe(alone);
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 1, stages: 1 }) }))).toBe(alone);
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: null, stages: 4 }) }))).toBe(alone);
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 2, stages: null }) }))).toBe(alone);
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 5, stages: 4 }) }))).toBe(alone);
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 0, stages: 4 }) }))).toBe(alone);
  });

  test("how many times the item has been run is history, never the progress a running row wears", () => {
    expect(stateLabel(wording, item(2, { place: place(2, "working"), attempts: 3 }))).toBe(wording("todo.label.state_working"));
    expect(stateLabel(wording, item(2, { place: place(2, "working", { stage: 1, stages: 4 }), attempts: 3 }))).toBe(wording("todo.label.state_stage", { state: wording("todo.label.state_working"), stage: "1", stages: "4" }));
  });

  test("a place whose job stands in no stage wears none even where the place names one", () => {
    expect(stateLabel(wording, item(2, { place: place(2, "closing", { stage: 2, stages: 4 }) }))).toBe(wording("todo.label.state_closing"));
    expect(stateLabel(wording, item(2, { place: place(2, "reporting", { stage: 2, stages: 4 }) }))).toBe(wording("todo.label.state_reporting"));
  });

  test("no row anywhere wears a job number", () => {
    for (const held of [item(1), item(2, { place: place(2, "working"), status: "running (Job #91)", attempts: 2 }), item(4, { done: true })]) {
      expect(stateLabel(wording, held)).not.toContain("Job #");
    }
  });

  test("a waiting request names the room and the person who asked", () => {
    expect(requesterLine(board.pending[0] as TodoItem, rooms)).toBe("Charlie Room · Heidi");
  });

  test("a room the console does not know is named by its number", () => {
    expect(requesterLine(item(9, { chatId: -1, requester: "someone" }), rooms)).toBe("-1 · someone");
  });

  test("an item filed with no room at all is just the requester", () => {
    expect(requesterLine(item(9, { chatId: null }), rooms)).toBe("Owner");
  });

  test("the model is the road of the agent the item names, and a running job's own road over it", () => {
    const plan = todoModelPlan();

    plan.value = { workers: { "bmo-agent": "deepseek/deepseek-flash" }, agents: { "coder-03": "registered/qwen3-turbo-chat" }, running: { 9: "claude-code/claude-opus-5-5" }, chosenBy: {} };

    // An item that names its agent wears that agent's road, whatever an older model label or its worker would say.
    expect(itemModel(item(8, { model: null, agent: "coder-03", worker: "bmo-agent" }))).toBe("QTC3");
    expect(itemModel(item(8, { model: "deepseek/deepseek-flash", agent: "coder-03", worker: "bmo-agent" }), true)).toBe("registered/qwen3-turbo-chat");
    // An item that names no agent wears the model its label names, whichever free agent runs it at the launch.
    expect(itemModel(item(8, { model: "claude-code/claude-opus-5-5", worker: "bmo-agent" }))).toBe("CC/CO55");
    // An item naming neither has no road chosen, so it wears no model, its worker notwithstanding.
    expect(itemModel(item(7, { model: null, worker: "unheard-of" }))).toBeNull();
    // A job of the item running names the road that run actually took.
    expect(itemModel(item(9, { model: null, worker: "bmo-agent" }))).toBe("CC/CO55");
    expect(itemModel(item(9, { model: null, worker: "bmo-agent" }), true)).toBe("claude-code/claude-opus-5-5");

    plan.value = null;
  });

  test("a line assigned by a model names its role's free agent, until a job names the agent it took", () => {
    const free = itemFreeAgent(item(8, { model: "model-a", role: "role-a", agent: null }));

    expect(free).toEqual({ role: "role-a", model: "model-a" });
    expect(freeAgentWords(wording, free!)).toEqual({
      label: wording("todo.label.assign_free", { role: "role-a" }),
      tip: wording("todo.label.assign_free_tip", { role: "role-a", model: "model-a" })
    });
    // A model named with no role is taken among the role its job runs as.
    expect(freeAgentWords(wording, itemFreeAgent(item(8, { model: "model-a", agent: null }))!).label).toBe(wording("todo.label.assign_free_any"));
    // An agent stands over a model, and a running job names its own agent.
    expect(itemFreeAgent(item(8, { model: "model-a", role: "role-a", agent: "agent-a" }))).toBeNull();
    expect(itemFreeAgent(item(8, { model: "model-a", role: "role-a", agent: null, jobAgent: "agent-b" }))).toBeNull();
    expect(itemFreeAgent(item(8, { model: null, agent: null }))).toBeNull();
  });

  test("the tooltip names the model whole, and while a job runs what chose its road in the pack's words", () => {
    todoModelPlan().value = {
      workers: { "bmo-agent": "deepseek/deepseek-flash" }, agents: {}, running: { 1: "claude-code/claude-opus-5-5", 2: "claude-code/claude-opus-5-5", 3: "codex/gpt-5.6-sol", 4: "deepseek/deepseek-flash", 5: "deepseek/deepseek-flash", 7: "deepseek/deepseek-flash" },
      chosenBy: { 1: "item", 2: "forced", 3: "pin", 4: "order", 7: "supply_line" as JobChosenBy }
    };

    const by = (key: string) => wording(key);

    expect(itemModelTip(wording, item(1, { model: "claude-code/claude-opus-5-5" }))).toBe(wording("todo.label.model_chosen_by", { model: "claude-code/claude-opus-5-5", by: by("todo.label.chosen_item") }));
    expect(itemModelTip(wording, item(2))).toBe(wording("todo.label.model_chosen_by", { model: "claude-code/claude-opus-5-5", by: by("todo.label.chosen_forced") }));
    expect(itemModelTip(wording, item(3))).toBe(wording("todo.label.model_chosen_by", { model: "codex/gpt-5.6-sol", by: by("todo.label.chosen_pin") }));
    expect(itemModelTip(wording, item(4))).toBe(wording("todo.label.model_chosen_by", { model: "deepseek/deepseek-flash", by: by("todo.label.chosen_order") }));
    // A running job the agency names no choice for carries the model whole alone, and an item that names no agent
    // carries none.
    expect(itemModelTip(wording, item(5))).toBe("deepseek/deepseek-flash");
    expect(itemModelTip(wording, item(6, { model: null, worker: "bmo-agent" }))).toBeNull();
    // A choice the agency adds later, which this console has no word for yet, is said by the name it arrived with.
    expect(itemModelTip(wording, item(7))).toBe(wording("todo.label.model_chosen_by", { model: "deepseek/deepseek-flash", by: "supply_line" }));

    todoModelPlan().value = null;
  });
});

describe("moving an item within the queue", () => {
  test("the first cannot go up and the last cannot go down", () => {
    expect(canMove(board.queue, 1, "up")).toBe(false);
    expect(canMove(board.queue, 1, "down")).toBe(true);
    expect(canMove(board.queue, 3, "down")).toBe(false);
    expect(canMove(board.queue, 3, "up")).toBe(true);
  });

  test("an item that is not in the queue moves neither way", () => {
    expect(canMove(board.queue, 9, "up")).toBe(false);
    expect(canMove(board.queue, 9, "down")).toBe(false);
  });
});

// Work merged and waiting for its deployment, or being put live by one, stands apart from the queue's own: a state,
// a filter, a count and a colour of its own (docs/web.md, the TODO panel's section).
describe("an item whose close merged its commit", () => {
  const COMMITS = [{ repository: null, commit: "abc" }];

  // A row whose close merged one commit: waiting for its repository's batch deployment, or being put live while a run
  // carries it, the job that closed it gone or still going beside the close.
  const merged = (id: number, state: "awaiting-deploy" | "deploying" = "awaiting-deploy", job: number | null = null): TodoItem =>
    item(id, { place: place(id, state, { job, waitingCommits: COMMITS }) });

  test("waits for its deployment or is being put live while one carries it, whether or not a job of it still goes", () => {
    expect(stateLabel(wording, merged(31))).toBe(wording("todo.label.state_awaiting_deploy"));
    expect(stateLabel(wording, merged(32, "deploying"))).toBe(wording("todo.label.state_deploying"));
    // A row says one place: one whose close merged its commit is worked on no more, so neither its word nor the
    // running chip takes it while its job still goes on past the close.
    expect(jobGoingOn(merged(33, "awaiting-deploy", 91).place.state)).toBe(false);
    expect(jobGoingOn(merged(33, "deploying", 91).place.state)).toBe(false);
    // A close that has not merged its commit yet is the close's own work going on, and says so.
    expect(stateLabel(wording, item(34, { place: place(34, "closing") }))).toBe(wording("todo.label.state_closing"));
    expect(stateColour(merged(31))).toBe("info");
    expect(stateColour(merged(32, "deploying"))).toBe("secondary");
    expect(stateColour(item(35))).toBe("neutral");
  });

  test("a wait for its deployment stands in the deploying tab, under the one being put live", () => {
    const deployBoard: TodoBoard = {
      ...board,
      queue: [...board.queue, merged(31), merged(32, "deploying")],
      standing: { ...board.standing, queue: 5, deploy: 2 }
    };

    expect(filterCount(deployBoard, "waiting")).toBe(2);
    expect(filterCount(deployBoard, "deploying")).toBe(2);
    expect(todoFilters()).not.toContain("deploy");
    expect(todoFilters()).toContain("deploying");

    const rows = (filter: TodoFilter) =>
      todoSections(wording, deployBoard, { filter, conditions: NO_CONDITIONS }).flatMap((section) => section.items.map((one) => one.id));

    expect(rows("deploying")).toEqual([32, 31]);
    expect(rows("waiting")).toEqual([1, 3]);
    expect(rows("running")).not.toContain(31);
    expect(todoSummary(wording, deployBoard)).toBe(
      [
        wording("todo.label.summary_queue", { n: "3" }),
        wording("todo.label.summary_deploying", { n: "2" }),
        wording("todo.label.summary_pending", { n: "1" })
      ].join(" · ")
    );
  });
});

describe("where an item stands is the code the agency answers", () => {
  // Whether a chip's own list holds the row: the sections are the one reading the panel shows by, so this asks
  // them rather than a private rule of the test's.
  function shownUnder(filter: TodoFilter, row: TodoItem): boolean {
    // The list the archive puts a row in: a hold the owner set stands in the held list alone, one waiting on an earlier
    // item or a check stands in the queue.
    const code = row.place.state;
    const owners = code === "held" && row.heldKind !== "follow" && row.heldKind !== "check";
    const own = owners ? "held" : code === "awaiting-approval" ? "pending" : code === "merged" ? "merged" : code === "dropped" ? "dropped" : code === "done" || code === "reporting" ? "done" : "queue";
    const every = { queue: [], pending: [], held: [], merged: [], dropped: [], done: [], [own]: [row] };

    return todoSections(wording, { ...board, ...every }, { filter, conditions: NO_CONDITIONS })
      .flatMap((section) => section.items.map((one) => one.id))
      .includes(row.id);
  }

  test("a status line written after the launch is never asked about: the row wears its place", () => {
    const running = item(2, { place: place(2, "working"), status: "waiting" });
    const waiting = item(1, { status: "running (Job #91)" });

    expect(stateLabel(wording, running)).toBe(wording("todo.label.state_working"));
    expect(stateLabel(wording, waiting)).toBe(wording("todo.label.state_waiting"));
    expect(canDrag(waiting)).toBe(true);
    expect(canDrag(running)).toBe(false);
  });

  test("a job waiting for its seat wears its own word and stands under the waiting chip, with no drag handle", () => {
    const row = item(3, { place: place(3, "waiting-seat") });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_waiting_seat"));
    expect(stateColour(row)).toBe("warning");
    expect(jobGoingOn("waiting-seat")).toBe(true);
    expect(shownUnder("running", row)).toBe(false);
    expect(shownUnder("waiting", row)).toBe(true);
    expect(canDrag(row)).toBe(false);
  });

  test("a wait for a model wears its own word and stands under the queue's rest", () => {
    const row = item(3, { place: place(3, "waiting-model") });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_waiting_model"));
    expect(stateColour(row)).toBe("warning");
    expect(jobGoingOn("waiting-model")).toBe(false);
    // Not work anybody is doing, and not the queue's plain rest either: its word and its mark say what it waits on.
    expect(shownUnder("running", row)).toBe(false);
    expect(shownUnder("waiting", row)).toBe(true);
    expect(canDrag(row)).toBe(true);
  });

  test("a row the console could not read says that, and is neither pinned nor counted as running", () => {
    const row = item(4, { place: place(4, "unread") });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_unread"));
    expect(stateColour(row)).toBe("neutral");
    expect(jobGoingOn("unread")).toBe(false);
    expect(shownUnder("waiting", row)).toBe(true);
    expect(shownUnder("running", row)).toBe(false);
  });

  test("work at or past the stage of its plan that works on the running system says so and carries its stage", () => {
    const row = item(5, { place: place(5, "checking-live", { stage: 4, stages: 5, liveStage: 4 }) });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_stage", { state: wording("todo.label.state_checking_live"), stage: "4", stages: "5" }));
    expect(jobGoingOn("checking-live")).toBe(true);
    expect(shownUnder("running", row)).toBe(true);
  });

  test("a report under its orderer's examination says so, carries the stage under examination, and counts with the work going on", () => {
    const row = item(6, { place: place(6, "reviewing", { stage: 2, stages: 4 }) });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_stage", { state: wording("todo.label.state_reviewing"), stage: "2", stages: "4" }));
    // The review of the final report has left the stages behind, so it stands its word alone.
    expect(stateLabel(wording, item(6, { place: place(6, "reviewing", { stage: null, stages: 4 }) }))).toBe(wording("todo.label.state_reviewing"));
    expect(stateColour(row)).toBe("info");
    expect(jobGoingOn("reviewing")).toBe(true);
    expect(shownUnder("running", row)).toBe(true);
  });

  test("being done and waiting on the owner stand before any run is asked about", () => {
    const draft = item(9, { awaitingApproval: true });

    expect(stateLabel(wording, draft)).toBe(wording("todo.label.state_awaiting_approval"));
    expect(stateLabel(wording, item(4, { done: true }))).toBe(wording("todo.label.state_done"));
    expect(rowVerbs(draft, [])).toContain("approve");
    expect(rowVerbs(draft, [])).not.toContain("hold");
  });

  test("a held row says who set it aside, and one winding down into a hold says that it is", () => {
    const held = item(6, { status: "held" });
    const winding = item(7, { place: place(7, "stopping"), status: "held" });
    const stopped = item(8, { status: "held", heldKind: "stop" });

    expect(stateLabel(wording, held)).toBe(wording("todo.label.held_plain"));
    expect(stateLabel(wording, winding)).toBe(wording("todo.label.held_pending"));
    expect(stateLabel(wording, stopped)).toBe(wording("todo.label.held_stop"));
    expect(stateIcon(stopped)).toBe("i-material-symbols-back-hand-outline");
    expect(shownUnder("held", held)).toBe(true);
    // Winding down into a hold is still work going on, so it stands under the running chip until it ends.
    expect(shownUnder("running", winding)).toBe(true);
    expect(shownUnder("held", winding)).toBe(false);
    expect([held, winding].every((row) => canDrag(row))).toBe(false);
    expect(rowVerbs(winding, [])).toContain("release");
  });

  test("a row waiting because its work order stopped is said and coloured as that, not as the queue's rest", () => {
    const row = item(10, { stopped: { reason: "the run gave no proper answer", place: null, failures: 2 } });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_stopped"));
    expect(stateColour(row)).toBe("warning");
    expect(stateIcon(row)).toBe("i-material-symbols-stop-circle-outline");
  });

  test("a row waiting only for its close is said, coloured and marked as that and still stands under waiting", () => {
    const row = item(11, { place: place(11, "waiting", { waitReason: "close-wait" }) });

    expect(stateLabel(wording, row)).toBe(wording("todo.label.state_close_wait"));
    expect(stateColour(row)).toBe("info");
    expect(stateIcon(row)).toBe("i-material-symbols-pending-actions");
    expect(shownUnder("waiting", row)).toBe(true);

    const both = item(12, {
      place: place(12, "waiting", { waitReason: "close-wait" }),
      stopped: { reason: "the run gave no proper answer", place: null, failures: 2 }
    });

    expect(stateLabel(wording, both)).toBe(wording("todo.label.state_stopped"));
  });

  test("every code stands under the chip its family names, and the running chip holds every job running now", () => {
    const chips: [ItemPlaceState, TodoFilter][] = [
      ["awaiting-approval", "pending"],
      ["waiting", "waiting"],
      ["waiting-model", "waiting"],
      ["unread", "waiting"],
      ["awaiting-deploy", "deploying"],
      ["deploying", "deploying"],
      ["held", "held"],
      ["stopping", "running"],
      ["merged", "merged"],
      ["dropped", "dropped"],
      ["done", "done"],
      ["reporting", "running"],
      ["starting", "running"],
      ["working", "running"],
      ["waiting-seat", "waiting"],
      ["reviewing", "running"],
      ["closing", "running"],
      ["checking-live", "running"]
    ];

    for (const [code, chip] of chips) {
      expect(shownUnder(chip, item(20, { place: place(20, code) }))).toBe(true);
      expect(jobRunsNow(code)).toBe(chip === "running");
    }

    // Each code stands under one chip alone.
    const rest = (todoFilters() as readonly TodoFilter[]).filter((one) => one !== "all");

    for (const [code, chip] of chips) {
      const row = item(21, { place: place(21, code) });

      expect(rest.filter((one) => one !== chip && shownUnder(one, row))).toEqual([]);
    }
  });

  test("the chip's word is the word the console wears for the code it stands for", () => {
    expect(filterLabel(wording, "running")).toBe(wording("todo.label.state_working"));
    expect(filterLabel(wording, "deploying")).toBe(wording("todo.label.state_deploying"));
    expect(filterLabel(wording, "pending")).toBe(wording("todo.label.state_awaiting_approval"));
    expect(filterLabel(wording, "waiting")).toBe(wording("todo.label.state_waiting"));
    expect(filterLabel(wording, "all")).toBe(wording("common.label.all"));
  });

  test("the nine tab names differ from each other in every language", () => {
    for (const language of ["ko", "en", "ja", "zh-CN"] as const) {
      const names = todoFilters().map((filter) => filterLabel(wordingIn(language), filter));

      expect(new Set(names).size).toBe(names.length);
    }
  });

  test("the tabs stand in the order work takes them, and a stored deploy tab no longer names one", () => {
    expect(todoFilters()).toEqual(["all", "pending", "waiting", "running", "deploying", "held", "merged", "dropped", "done"]);
    expect(isTodoFilter("deploy")).toBe(false);
  });

  test("a hold standing in the queue wears its own word, mark and colour, and is shown by the queue tab alone", () => {
    const follow = item(22, { place: place(22, "held"), status: "held", heldAt: NOW, heldKind: "follow" });
    const check = item(23, { place: place(23, "held"), status: "held", heldAt: NOW, heldKind: "check" });
    const owners = item(24, { place: place(24, "held"), status: "held", heldAt: NOW });

    expect(stateLabel(wording, follow)).toBe(wording("todo.label.held_follow"));
    expect(stateLabel(wording, check)).toBe(wording("todo.label.held_check"));
    expect(stateLabel(wording, follow)).not.toBe(stateLabel(wording, owners));
    expect(stateIcon(follow)).not.toBe(stateIcon(owners));
    expect(stateIcon(check)).not.toBe(stateIcon(follow));
    expect(stateColour(follow)).toBe("info");
    expect(stateColour(check)).toBe("warning");
    expect(stateColour(owners)).toBe("neutral");

    for (const row of [follow, check]) {
      expect(shownUnder("waiting", row)).toBe(true);
      expect(shownUnder("held", row)).toBe(false);
      expect(shownUnder("running", row)).toBe(false);
      expect(canDrag(row)).toBe(false);
      expect(rowVerbs(row, [])).toContain("release");
      expect(heldLine(wording, row, () => "yesterday")).toBe(
        wording("todo.label.held_since", { since: "yesterday", kind: stateLabel(wording, row) })
      );
    }

    expect(shownUnder("waiting", owners)).toBe(false);
    expect(shownUnder("held", owners)).toBe(true);
  });

  test("a hold of the owner's is shown by no queue tab even while a search reaches every section", () => {
    const owners = item(24, { place: place(24, "held"), status: "held", heldAt: NOW });
    const queued = item(25, { place: place(25, "held"), status: "held", heldAt: NOW, heldKind: "follow" });
    const held: TodoBoard = { ...board, queue: [queued], held: [owners] };
    const ids = (filter: TodoFilter) =>
      todoSections(wording, held, { ...DEFAULT_VIEW, filter }).flatMap((section) => section.items.map((one) => one.id));

    expect(ids("waiting")).toEqual([25]);
    expect(ids("held")).toEqual([24]);
  });

  test("the queue tab counts the waits of the queue, the holds among them and no wait for a deployment", () => {
    const mixed: TodoBoard = {
      ...board,
      queue: [
        ...board.queue,
        item(22, { place: place(22, "held"), status: "held", heldAt: NOW, heldKind: "follow" }),
        item(23, { place: place(23, "held"), status: "held", heldAt: NOW, heldKind: "check" }),
        item(31, { place: place(31, "awaiting-deploy", { waitingCommits: [{ repository: null, commit: "abc" }] }) }),
        item(32, { place: place(32, "deploying", { waitingCommits: [{ repository: null, commit: "abc" }] }) })
      ],
      standing: { ...board.standing, queue: 7, running: 1, deploy: 2, held: 1 }
    };

    expect(filterCount(mixed, "waiting")).toBe(4);
    expect(filterCount(mixed, "held")).toBe(1);
    expect(filterCount(mixed, "pending")).toBe(1);
    expect(filterCount(mixed, "deploying")).toBe(2);
    expect(filterCount(mixed, "all")).toBeNull();
    expect(todoSummary(wording, mixed)).toBe(
      [
        wording("todo.label.summary_queue", { n: "5" }),
        wording("todo.label.summary_deploying", { n: "2" }),
        wording("todo.label.summary_pending", { n: "1" }),
        wording("todo.label.summary_held", { n: "1" })
      ].join(" · ")
    );
  });

  test("the pin lifts every row a job is still going on for, a wait for its seat among them, and leaves the rest in order", () => {
    const rows = [
      item(31, { place: place(31, "waiting") }),
      item(32, { place: place(32, "waiting-seat") }),
      item(33, { place: place(33, "unread") }),
      item(34, { place: place(34, "working") }),
      item(35, { place: place(35, "reviewing") })
    ];

    expect(queueSection({ ...board, queue: rows }).map((one) => one.id)).toEqual([34, 32, 35, 31, 33]);
  });

  test("a row whose job is at work stands above one whose job waits, whatever their places in the queue", () => {
    const resting = { for: "background-work" as const, since: null, resting: true, seat: null, checkout: null, service: null, question: null, parked: null, check: null, orderer: null, owes: null, reason: null, said: null, waits: [] };
    const rows = [
      item(41, { place: place(41, "working", { job: 410, jobWaiting: resting }) }),
      item(42, { place: place(42, "reviewing", { job: 420 }) }),
      item(43, { place: place(43, "waiting") }),
      item(44, { place: place(44, "working", { job: 440 }) }),
      item(45, { place: place(45, "closing", { job: 450 }) })
    ];

    expect(queueSection({ ...board, queue: rows }).map((one) => one.id)).toEqual([44, 45, 41, 42, 43]);
  });
});

// A job whose send stands without progress, or that keeps failing the same check over a checkout that did not change,
// is said on a line of its own, the sharper telling first (docs/web.md, the TODO panel's section).
describe("a job that makes no progress", () => {
  const BEGIN = (NOW + 60) * 1_000;
  const stuck = (over: Partial<ItemPlace>): TodoItem => item(5, { place: place(5, "working", { job: 91, ...over }) });
  const moment = (at: number) => wording("todo.label.job_wait_since", { time: waitingMoment(at) });

  test("says no progress, since when and for how long, and nothing where the job moves", () => {
    expect(jobStuckLine(wording, stuck({ jobStalled: { since: BEGIN } }), NOW + 60 + 1_500)).toBe(
      [wording("todo.label.job_stalled"), moment(BEGIN), wording("common.label.minutes", { m: 25 })].join(" · ")
    );
    expect(jobStuckLine(wording, stuck({}), NOW)).toBeNull();
    expect(jobStuckLine(wording, item(6), NOW)).toBeNull();
  });

  test("says the check failing again over a checkout that did not change, ahead of the plain mark", () => {
    const row = stuck({
      jobStalled: { since: BEGIN },
      jobLooping: { command: "bmo check", runs: 6, failed: 2, since: BEGIN, changedAt: BEGIN - 600_000 }
    });

    expect(jobStuckLine(wording, row, NOW + 60 + 1_500)).toBe(
      [
        wording("todo.label.job_looping", { runs: 6 }),
        "bmo check",
        wording("todo.label.job_looping_failed", { failed: 2 }),
        moment(BEGIN),
        wording("todo.label.job_looping_changed", { time: waitingMoment(BEGIN - 600_000) })
      ].join(" · ")
    );
    // A run whose runner counts no cases says none.
    expect(
      jobStuckLine(wording, stuck({ jobLooping: { command: "bmo check", runs: 3, failed: null, since: BEGIN, changedAt: BEGIN } }), NOW)
    ).not.toContain(wording("todo.label.job_looping_failed", { failed: 0 }).replace("0", ""));
  });

  test("parts the command from the counts and times after it", () => {
    const command = "for n in 1 2 3\ndo echo $n\ndone";
    const row = stuck({ jobLooping: { command, runs: 6, failed: 2, since: BEGIN, changedAt: BEGIN } });

    expect(jobStuckPieces(wording, row, NOW)).toEqual({
      lead: `${wording("todo.label.job_looping", { runs: 6 })} · ${command}`,
      tail: [
        wording("todo.label.job_looping_failed", { failed: 2 }),
        moment(BEGIN),
        wording("todo.label.job_looping_changed", { time: waitingMoment(BEGIN) })
      ].join(" · ")
    });
    expect(jobStuckPieces(wording, stuck({ jobStalled: { since: BEGIN } }), NOW)?.lead).toBe(wording("todo.label.job_stalled"));
  });

  test("is found by a search, in the very words the row shows", () => {
    const row = stuck({ jobStalled: { since: BEGIN } });
    const line = jobStuckLine(wording, row, NOW + 60);

    expect(todoSearchFields(wording, row, [], NOW + 60).find((field) => field.label === wording("todo.label.field_job_stuck"))?.text).toBe(line);
  });
});

describe("an item whose job is still writing its report", () => {
  test("a done item whose agency job is still going is reporting, and wears the reporting word", () => {
    const held = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, status: "done" });

    expect(held.place.state).toBe("reporting");
    expect(stateLabel(wording, held)).toBe(wording("todo.label.state_reporting"));
  });

  test("the same item is done once the agency says its job ended", () => {
    const held = item(5, { done: true, doneAt: REPORTED, status: "done" });

    expect(held.place.state).toBe("done");
    expect(stateLabel(wording, held)).toBe(wording("todo.label.state_done"));
  });

  test("no clock bounds it: the console asks no age of its own for a report still going out", () => {
    // Whether the report is still going out is the agency's answer alone, so no moment the row carries is asked.
    const held = (ago: number): TodoItem => item(5, { place: place(5, "reporting", { job: 51 }), done: true, doneAt: NOW - ago });

    expect(stateLabel(wording, held(60))).toBe(wording("todo.label.state_reporting"));
    expect(stateLabel(wording, held(24 * 60 * 60))).toBe(wording("todo.label.state_reporting"));
    expect(stateLabel(wording, held(0))).toBe(wording("todo.label.state_reporting"));
  });

  test("a report going out still names the job it goes out on, so its log stands", () => {
    const reporting = item(5, { place: place(5, "reporting", { job: 51 }), done: true, doneAt: REPORTED, status: "done" });

    expect(jobGoingOn(reporting.place.state)).toBe(true);
    expect(jobLogStands(reporting.place)).toBe(true);
  });

  test("the row stays at the head of the queue with the running ones, and not among the finished", () => {
    // Standing in the queue's line where it was taken: no weight of its own, the place it holds in the line.
    const reporting = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, status: "done" });
    const sections = todoSections(wording, { ...board, done: [reporting, ...board.done] }, { ...DEFAULT_VIEW, filter: "all" });

    expect(jobGoingOn(reporting.place.state)).toBe(true);
    expect(queueRows(sections).map((entry) => entry.id)).toEqual([2, 5, 1, 3]);
    expect(sections.find((section) => section.key === "running")?.items.map((entry) => entry.id)).toEqual([2, 5]);
    expect(sections.find((section) => section.key === "done")?.items.map((entry) => entry.id)).toEqual([4]);
  });

  test("the running tab shows it and its badge counts it, and the waiting tab does neither", () => {
    const reporting = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, status: "done" });
    const withReporting = { ...board, done: [reporting, ...board.done] };
    const shownUnder = (filter: TodoFilter) =>
      todoSections(wording, withReporting, { ...DEFAULT_VIEW, filter }).flatMap((section) => section.items.map((entry) => entry.id));

    expect(shownUnder("running")).toEqual([2, 5]);
    expect(shownUnder("waiting")).toEqual([1, 3]);
    expect(filterCount(withReporting, "running")).toBe(filterCount(board, "running")! + 1);
    expect(filterCount(withReporting, "waiting")).toBe(filterCount(board, "waiting"));
  });

  test("the header counts it with the queue it is standing in", () => {
    const reporting = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, priority: -2 });

    expect(todoSummary(wording, { ...board, done: [reporting, ...board.done] })).toBe(summary(4, 1));
    expect(todoSummary(wording, board)).toBe(summary(3, 1));
  });

  test("the other four states are what they were", () => {
    expect(item(1).place.state).toBe("waiting");
    expect(item(2, { place: place(2, "working") }).place.state).toBe("working");
    // A draft the owner has not approved is answered before anything of a job could be: no queue takes it up, so no
    // job of it stands at any place.
    expect(item(9, { place: place(9, "awaiting-approval"), approved: false, awaitingApproval: true }).place.state).toBe("awaiting-approval");
    expect(item(4, { done: true, doneAt: REPORTED }).place.state).toBe("done");

    const sections = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "all" });

    expect(queueRows(sections).map((entry) => entry.id)).toEqual([2, 1, 3]);
    expect(sections.find((section) => section.key === "done")?.items.map((entry) => entry.id)).toEqual([4]);
  });
});

describe("the colour a row's word wears", () => {
  // The reporting state is built the way the state's own tests build it: marked done with the agency's job for it
  // still going.
  const reporting = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, status: "done" });

  test("each state wears its own, and done wears the console's word for finished", () => {
    expect(stateColour(item(4, { done: true }))).toBe("success");
    expect(stateColour(item(2, { place: place(2, "working") }))).toBe("primary");
    expect(stateColour(item(9, { approved: false, awaitingApproval: true }))).toBe("warning");
    expect(stateColour(item(1))).toBe("neutral");
    expect(stateColour(item(7, { status: "held", heldAt: NOW }))).toBe("neutral");
  });

  test("a done row whose run is still going wears what a running row wears", () => {
    expect(reporting.place.state).toBe("reporting");
    expect(stateColour(reporting)).toBe(stateColour(item(2, { place: place(2, "working") })));
  });

  test("done is told apart by its colour from every state standing beside it", () => {
    const done = stateColour(item(4, { done: true }));

    for (const other of [
      item(2, { place: place(2, "working") }),
      item(7, { status: "held", heldAt: NOW }),
      item(1),
      item(9, { approved: false, awaitingApproval: true }),
      reporting
    ]) {
      expect(stateColour(other)).not.toBe(done);
    }
  });
});

// An item held while its run still goes is on its way to a hold, not there yet: it keeps its place in
// the queue under its own word until the run has ended.
describe("an item held while it still runs", () => {
  const stopping = item(8, { place: place(8, "stopping"), status: "held", heldAt: NOW });

  test("reads as waiting to stop in the warning colour, and as held once nothing of it runs", () => {
    expect(stopping.place.state).toBe("stopping");
    expect(stateLabel(wording, stopping)).toBe(wording("todo.label.held_pending"));
    expect(stateColour(stopping)).toBe("warning");
    expect(item(8, { status: "held", heldAt: NOW }).place.state).toBe("held");
    // Held is bmo-job's state, never a report: a hold made with no reason carries none, and a report outlives its hold.
    expect(item(8, { status: "held" }).place.state).toBe("held");
    expect(item(8, { heldAt: NOW }).place.state).toBe("waiting");
  });

  // The kinds of setting aside never share a word, and none of them is a bare pause.
  test("says who set it aside: the owner's stop reads as stopping then stopped, a failure hold as held for failures", () => {
    const stopped = item(9, { place: place(9, "stopping"), status: "held", heldAt: NOW, heldKind: "stop", heldReason: "wrong direction" });
    expect(stateLabel(wording, stopped)).toBe(wording("live.status.stopping"));
    expect(stateColour(stopped)).toBe("warning");
    expect(stateIcon(stopped)).toBe("i-material-symbols-back-hand-outline");
    const ended = item(9, { status: "held", heldAt: NOW, heldKind: "stop", heldReason: "wrong direction" });
    expect(stateLabel(wording, ended)).toBe(wording("todo.label.held_stop"));
    expect(stateColour(ended)).toBe("neutral");
    expect(stateLabel(wording, item(10, { status: "held", heldAt: NOW, heldKind: "failure" }))).toBe(wording("todo.label.held_failure"));
    expect(stateLabel(wording, item(13, { place: place(13, "stopping"), status: "held", heldAt: NOW, heldKind: "pause" }))).toBe(wording("todo.label.held_pausing"));
    expect(stateLabel(wording, item(13, { status: "held", heldAt: NOW, heldKind: "pause" }))).toBe(wording("todo.label.held_pause"));
    expect(stateLabel(wording, item(11, { status: "held", heldAt: NOW }))).toBe(wording("todo.label.held_plain"));
    expect(stateIcon(item(11, { status: "held", heldAt: NOW }))).toBe("i-material-symbols-pause-circle-outline");
  });

  // The layer turns no mark of its own accord, so the badge spins the running mark while the run is under way.
  test("spins its mark while its run is under way and holds it still at rest", () => {
    expect(stateIconClass(item(2, { place: place(2, "working"), attempts: 1 }))).toBe("animate-spin motion-reduce:animate-none");
    expect(stateIconClass(item(9, { place: place(9, "stopping"), status: "held", heldAt: NOW, heldKind: "stop" }))).toBe("");
    expect(stateIconClass(item(11, { status: "held", heldAt: NOW }))).toBe("");
  });

  test("says its job notices are off with their reason, and since when where a stamp is given", () => {
    const off = item(14, { noticesOff: { reason: "known", at: NOW } });

    expect(noticesOffLine(wording, item(14))).toBeNull();
    expect(noticesOffLine(wording, off)).toBe(wording("todo.label.notices_off", { reason: "known" }));
    expect(noticesOffLine(wording, off, () => "then")).toBe(wording("todo.label.notices_off_since", { since: "then", reason: "known" }));
  });

  test("can have its job notices switched while it is neither finished nor merged", () => {
    expect(canSwitchNotices(item(15))).toBe(true);
    expect(canSwitchNotices(item(15, { status: "held", heldAt: NOW }))).toBe(true);
    expect(canSwitchNotices(item(15, { done: true }))).toBe(false);
    expect(canSwitchNotices(item(15, { mergedInto: 3 }))).toBe(false);
  });

  test("can be stopped while something of it is in flight, unless it is already his stop", () => {
    expect(canStop(item(12, { place: place(12, "working") }))).toBe(true);
    expect(canStop(item(12, { orderActive: true }))).toBe(true);
    expect(canStop(item(12, { place: place(12, "stopping"), status: "held", heldAt: NOW }))).toBe(true);
    expect(canStop(item(12, {}))).toBe(false);
    expect(canStop(item(12, { place: place(12, "working"), status: "held", heldAt: NOW, heldKind: "stop" }))).toBe(false);
    expect(canStop(item(12, { place: place(12, "working"), done: true }))).toBe(false);
    expect(heldLine(wording, item(12, { status: "held", heldAt: NOW, heldKind: "stop", heldReason: "wrong turn" }), () => "yesterday")).toBe(wording("todo.label.held_since_reason", { since: "yesterday", kind: wording("todo.label.held_stop"), reason: "wrong turn" }));
    expect(heldLine(wording, item(12, { status: "held", heldAt: NOW }), () => "yesterday")).toBe(wording("todo.label.held_since", { since: "yesterday", kind: wording("todo.label.held_plain") }));
    // A hold given no reason left no report: the line says its kind alone, and a row no longer held says nothing.
    expect(heldLine(wording, item(12, { status: "held", heldKind: "pause" }), () => "yesterday")).toBe(wording("todo.label.held_pause"));
    expect(heldLine(wording, item(12, { heldAt: NOW, heldReason: "earlier" }), () => "yesterday")).toBeNull();
    expect(heldLine(wording, item(12, {}), () => "yesterday")).toBeNull();
  });

  test("stands in the queue section, shown by the all and running tabs and hidden by the waiting tab", () => {
    const withStopping: TodoBoard = { ...board, queue: [...board.queue, stopping] };
    const ids = (filter: TodoFilter) =>
      todoSections(wording, withStopping, { ...DEFAULT_VIEW, filter }).flatMap((section) => section.items.map((one) => one.id));

    expect(ids("all")).toContain(8);
    expect(ids("running")).toContain(8);
    expect(ids("waiting")).not.toContain(8);
  });
});

describe("the conditions beyond the state", () => {
  const worker: TodoConditions = { ...NO_CONDITIONS, worker: "agent-a" };

  test("are counted, and none is what a fresh view carries", () => {
    expect(conditionCount(DEFAULT_VIEW.conditions)).toBe(0);
    expect(conditionCount({ ...worker, unfinished: "open" })).toBe(2);
  });

  test("go to the archive as only the ones that are set", () => {
    expect(conditionQuery(NO_CONDITIONS)).toEqual({});
    expect(conditionQuery({ ...worker, chat: "-1002" })).toEqual({ worker: "agent-a", chat: "-1002" });
  });

  test("are read back from a stored view or a query, and nothing else passes for one", () => {
    expect(conditionsOf(undefined)).toEqual(NO_CONDITIONS);
    expect(conditionsOf({ worker: " agent-a ", unfinished: "open", chat: "-1002", requester: "Owner", question: "awaiting" })).toEqual({
      worker: "agent-a",
      unfinished: "open",
      chat: "-1002",
      requester: "Owner",
      question: "awaiting"
    });
    expect(conditionsOf({ worker: "", unfinished: "maybe", cowork: 1, chat: "room", requester: ["Owner"], question: "open" })).toEqual(NO_CONDITIONS);
    expect(conditionsOf({ chat: "-" })).toEqual({ ...NO_CONDITIONS, chat: "-" });
  });

  test("leave standing only the sections that hold something", () => {
    const sections = todoSections(wording, { ...board, queue: [] }, { ...DEFAULT_VIEW, conditions: worker });

    expect(sections.map((section) => section.key)).toEqual(["pending", "done"]);
    expect(todoSections(wording, { ...board, queue: [] }, DEFAULT_VIEW).map((section) => section.key)).toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "done"]);
  });

  test("take the handles away, since the rows between are hidden", () => {
    const view = { ...DEFAULT_VIEW, conditions: worker };

    expect(dragBlocked(view)).toBe(true);
    expect(canDrag(item(1), view)).toBe(false);
  });
});

describe("filtering the panel by state", () => {
  test("everything stands when nothing is filtered out", () => {
    expect(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "all" }).map((section) => section.key)).toEqual(todoFilters().filter((filter) => filter !== "all" && filter !== "dropped"));
  });

  test("one state leaves only the sections that can hold it", () => {
    const running = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "running" });

    expect(running.map((section) => section.key)).toEqual(["running"]);
    expect(running[0]?.items.map((entry) => entry.id)).toEqual([2]);

    const waiting = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "waiting" });

    expect(waiting[0]?.items.map((entry) => entry.id)).toEqual([1, 3]);
    expect(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "pending" }).map((s) => s.key)).toEqual(["pending"]);
    expect(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "done" }).map((s) => s.key)).toEqual(["done"]);
  });

  test("a filter that empties a section leaves the section saying so rather than lying", () => {
    const sections = todoSections(wording, { ...board, queue: [] }, { ...DEFAULT_VIEW, filter: "waiting" });

    expect(sections[0]?.items).toEqual([]);
    expect(sections[0]?.empty).toBe(wording("todo.message.section_waiting_empty"));
  });

  test("the filter words are the words the rows wear", () => {
    expect(filterLabel(wording, "all")).toBe(wording("common.label.all"));
    expect(filterLabel(wording, "waiting")).toBe(wording("todo.label.state_waiting"));
    expect(filterLabel(wording, "running")).toBe(wording("todo.label.state_working"));
    expect(isTodoFilter("waiting")).toBe(true);
    expect(isTodoFilter("nonsense")).toBe(false);
  });
});

describe("the order the rows stand in", () => {
  test("queue order is the owner's own, under the row a job is going on for", () => {
    const queue = queueRows(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "all" }));

    expect(queue.map((entry) => entry.id)).toEqual([2, 1, 3]);
  });
});

describe("which button is waiting", () => {
  test("the two arrows of one row are two different buttons", () => {
    expect(busyKey(7, "move", "up")).not.toBe(busyKey(7, "move", "down"));
  });

  test("an arrow and a save on one row are two different buttons", () => {
    expect(busyKey(7, "move", "up")).not.toBe(busyKey(7, "approve"));
  });

  test("the same button on two rows is two different buttons", () => {
    expect(busyKey(7, "approve")).not.toBe(busyKey(8, "approve"));
  });

  test("the same button named twice is the same name, so approve and save-the-note wait as one", () => {
    expect(busyKey(7, "approve")).toBe(busyKey(7, "approve"));
  });
});

describe("what a press holds back while it runs", () => {
  test("drop is not offered while something else on its row runs", () => {
    expect(busyBlocks(new Set([busyKey(7, "approve")]), 7, "drop")).toBe(true);
    expect(busyBlocks(new Set([busyKey(7, "move", "up")]), 7, "drop")).toBe(true);
  });

  test("nothing else on the row is offered while its drop runs", () => {
    expect(busyBlocks(new Set([busyKey(7, "drop")]), 7, "approve")).toBe(true);
    expect(busyBlocks(new Set([busyKey(7, "drop")]), 7, "hold")).toBe(true);
  });

  test("two buttons that are not drop run side by side", () => {
    const busy = new Set([busyKey(7, "move", "up"), busyKey(7, "approve")]);

    expect(busyBlocks(busy, 7, "move")).toBe(false);
    expect(busyBlocks(busy, 7, "approve")).toBe(false);
    expect(busyBlocks(busy, 7, "top")).toBe(false);
  });

  test("one row's press holds back nothing of another row", () => {
    expect(busyBlocks(new Set([busyKey(7, "drop")]), 8, "approve")).toBe(false);
    expect(busyBlocks(new Set([busyKey(7, "approve")]), 8, "drop")).toBe(false);
  });

  test("a drop that is running does not hold itself back", () => {
    expect(busyBlocks(new Set([busyKey(7, "drop")]), 7, "drop")).toBe(false);
  });

  test("nothing waiting holds nothing back", () => {
    expect(busyBlocks(new Set(), 7, "drop")).toBe(false);
    expect(busyBlocks(new Set(), 7, "approve")).toBe(false);
  });
});

describe("sending an item to the front", () => {
  test("moves anything but the one already standing there", () => {
    expect(canTop(board.queue, 2)).toBe(true);
    expect(canTop(board.queue, 1)).toBe(false);
    expect(canTop(board.queue, 9)).toBe(false);
  });
});

// A row's own menu offers what the opened row offers for the state it is in, and nothing it does not
// (docs/web.md, the TODO panel's section).
describe("what a row's menu offers", () => {
  const queue = [item(1), item(2), item(3)];

  test("a request waiting on him is approved or thrown out, never set aside: bmo-job holds no draft", () => {
    expect(rowVerbs(item(9, { approved: false, awaitingApproval: true, status: "draft" }), queue)).toEqual(["approve", "append", "drop"]);
  });

  test("an approved row behind another is set aside, sent to the front or thrown out", () => {
    expect(rowVerbs(item(2), queue)).toEqual(["hold", "top", "append", "drop"]);
    expect(rowVerbs(item(1), queue)).not.toContain("top");
  });

  test("a running row opens its job's log first and can still be set aside", () => {
    // The place names the job under way, and that is the log the row opens.
    expect(rowVerbs(item(2, { place: place(2, "working", { job: 91 }) }), queue)).toEqual(["log", "hold", "top", "append", "drop"]);
  });

  test("a row whose job ended with its commit on its way live still opens that job's log", () => {
    expect(rowVerbs(item(2, { place: place(2, "awaiting-deploy", { waitingCommits: [{ repository: null, commit: "abc" }] }) }), queue).at(0)).toBe("log");
    expect(rowVerbs(item(2, { place: place(2, "closing", { job: 91 }) }), queue).at(0)).toBe("log");
    // A row no job ever ran for, and whose close named nothing, has no log to open.
    expect(rowVerbs(item(2, { place: place(2, "waiting") }), queue).at(0)).toBe("hold");
    expect(rowVerbs(item(2), queue)).not.toContain("log");
  });

  test("a row set aside offers its release in place of the hold, whether or not a report says why", () => {
    for (const heldAt of [null, 1_756_800_100]) {
      for (const heldKind of ["pause", "stop", "failure"] as const) {
        expect(rowVerbs(item(2, { status: "held", heldAt, heldKind }), queue)).toEqual(["release", "append", "drop"]);
      }
    }
  });

  test("a hold report left on a row no longer held offers the hold, not its release", () => {
    expect(rowVerbs(item(2, { heldAt: 1_756_800_100, heldReason: "earlier" }), queue)).toEqual(["hold", "top", "append", "drop"]);
  });

  test("a row its own job holds until its commit goes live offers neither the hold nor its release", () => {
    const verbs = rowVerbs(item(2, { status: "held", place: place(2, "awaiting-deploy", { waitingCommits: [{ repository: null, commit: "abc" }] }) }), queue);

    expect(verbs).not.toContain("hold");
    expect(verbs).not.toContain("release");
  });

  test("a finished or merged row offers nothing, so no menu opens over it", () => {
    expect(rowVerbs(item(2, { done: true, doneAt: 1_756_800_100 }), queue)).toEqual([]);
    expect(rowVerbs(item(2, { mergedInto: 1 }), queue)).toEqual([]);
  });
});

describe("an item's approval", () => {
  test("an item only recommended still awaits the owner's approval", () => {
    expect(item(9, { approved: false, awaitingApproval: true, recommended: true }).place.state).toBe("awaiting-approval");
  });
});

describe("dragging a row to a place of its own", () => {
  // A queue with no run going on in it, so that what is read here is the drop's own arrangement
  // and nothing else. What the pin does to a drop has a block of its own below.
  const queue = [item(1), item(2), item(3)];

  // The queue section as the panel shows it, with a row that is done and still reporting
  // standing in it where its priority puts it.
  const reporting = item(5, { place: place(5, "reporting"), done: true, doneAt: REPORTED, priority: -2, position: 0, status: "done" });
  const shown = todoSections(wording, { ...board, queue, done: [reporting, ...board.done] }, { ...DEFAULT_VIEW, filter: "all" });
  const withReporting = queueRows(shown);

  test("dragging a row up puts it before the row it was dropped on", () => {
    expect(reorderedQueue(queue, 3, 1)).toEqual([3, 1, 2]);
    expect(reorderedQueue(queue, 3, 2)).toEqual([1, 3, 2]);
  });

  test("dragging a row down puts it after the row it was dropped on", () => {
    expect(reorderedQueue(queue, 1, 3)).toEqual([2, 3, 1]);
    expect(reorderedQueue(queue, 1, 2)).toEqual([2, 1, 3]);
  });

  test("dropping a row on itself changes nothing, and so does dropping on a row that is not there", () => {
    expect(reorderedQueue(queue, 2, 2)).toEqual([1, 2, 3]);
    expect(reorderedQueue(queue, 2, 9)).toEqual([1, 2, 3]);
    expect(reorderedQueue(queue, 9, 2)).toEqual([1, 2, 3]);
  });

  test("what comes back is the queue itself, only differently arranged", () => {
    for (const dragged of [1, 2, 3]) {
      for (const over of [1, 2, 3]) {
        expect([...reorderedQueue(queue, dragged, over)].sort()).toEqual([1, 2, 3]);
      }
    }
  });

  test("a row that is only reporting is no part of the order the bot is asked for", () => {
    expect(withReporting.map((entry) => entry.id)).toEqual([5, 1, 2, 3]);
    expect(reorderedQueue(withReporting, 3, 1)).toEqual([3, 1, 2]);
    expect(reorderedQueue(withReporting, 1, 5)).toEqual([1, 2, 3]);
  });

  test("only a row that is waiting carries a handle", () => {
    expect(canDrag(item(1), DEFAULT_VIEW)).toBe(true);
    expect(canDrag(item(2, { place: place(2, "working") }), DEFAULT_VIEW)).toBe(false);
    expect(canDrag(reporting, DEFAULT_VIEW)).toBe(false);
    expect(canDrag(item(4, { done: true, doneAt: REPORTED }), DEFAULT_VIEW)).toBe(false);
    expect(canDrag(item(9, { approved: false, awaitingApproval: true }), DEFAULT_VIEW)).toBe(false);
  });

  test("the waiting tab drags like the whole list, and no other tab or search does", () => {
    const waiting = { ...DEFAULT_VIEW, filter: "waiting" } as const;
    const held = { ...DEFAULT_VIEW, filter: "held" } as const;

    expect(dragBlocked(DEFAULT_VIEW)).toBe(false);
    expect(dragBlocked(waiting)).toBe(false);
    expect(canDrag(item(1), waiting)).toBe(true);
    expect(dragBlocked(held)).toBe(true);
    expect(dragBlocked(DEFAULT_VIEW, true)).toBe(true);
    expect(canDrag(item(1), DEFAULT_VIEW, true)).toBe(false);
  });

  test("an order dropped under the waiting tab still names the running row it hid", () => {
    const rows = queueSection(board);

    expect(rows.map((row) => row.id)).toEqual([2, 1, 3]);
    expect(reorderedQueue(rows, 3, 1)).toEqual([2, 3, 1]);
  });

  test("the rows stand in the saved order at once, numbered from the front", () => {
    const moved = boardInOrder(board, [3, 1, 2]);

    expect(moved.queue.map((entry) => entry.id)).toEqual([3, 1, 2]);
    expect(moved.queue.map((entry) => entry.position)).toEqual([1, 2, 3]);

    // Nothing outside the queue is touched, and neither is the board that was handed over.
    expect(moved.pending).toEqual(board.pending);
    expect(moved.done).toEqual(board.done);
    expect(board.queue.map((entry) => entry.id)).toEqual([1, 2, 3]);
  });

  test("a row whose place the order leaves as it was stays the item it was", () => {
    const moved = boardInOrder(board, [2, 1, 3]);

    expect(moved.queue.find((entry) => entry.id === 3)).toBe(board.queue.find((entry) => entry.id === 3)!);
    expect(moved.queue.find((entry) => entry.id === 1)).not.toBe(board.queue.find((entry) => entry.id === 1)!);
  });
});

// A re-read hands the rows that came back as they were the very items already in hand, so the panel draws again only
// the rows that changed (docs/web.md, the TODO panel's section).
describe("a re-read of the board", () => {
  test("keeps every item that came back as it was, wherever it stands, and takes the changed ones as they came", () => {
    const answer: TodoBoard = structuredClone(board);

    answer.queue[1] = { ...answer.queue[1]!, title: "a changed title" };
    // An item that moved to another list is still the same item.
    answer.done = [...answer.done, structuredClone(board.queue[2]!)];
    answer.queue = answer.queue.slice(0, 2);

    const kept = sameItemsKept(board, answer);

    expect(kept.queue[0]).toBe(board.queue[0]!);
    expect(kept.queue[1]).toBe(answer.queue[1]!);
    expect(kept.done.at(-1)).toBe(board.queue[2]!);
    expect(kept.pending.every((entry, at) => entry === board.pending[at])).toBe(true);
    expect(kept.doneTotal).toBe(answer.doneTotal);
  });
});

// A word naming the one item it moved reads that item's line alone and puts it in where it stands (docs/web.md, the
// TODO panel's section); a line that left its list or is not in hand says the board's lines changed.
describe("a line read again on a word naming its item", () => {
  test("stands where it stood, moves the queue's running count, and leaves every other line the item it was", () => {
    const waiting: TodoBoard = { ...board, queue: [item(1), item(2, { place: place(2, "waiting") }), item(3)], standing: { ...board.standing, running: 0 } };
    const started = { ...waiting.queue[1]!, place: place(2, "working") };
    const patched = patchedBoard(waiting, [{ list: "queue", item: started }]);

    expect(patched?.queue.map((entry) => entry.id)).toEqual([1, 2, 3]);
    expect(patched?.queue[1]).toBe(started);
    expect(patched?.queue[0]).toBe(waiting.queue[0]!);
    expect(patched?.pending).toBe(waiting.pending);
    expect(patched?.standing.running).toBe(1);
  });

  test("a job reaching its seat wait moves nothing into the running count, and leaving it for work does", () => {
    const waiting: TodoBoard = { ...board, queue: [item(1, { place: place(1, "waiting") })], standing: { ...board.standing, running: 0 } };
    const under = (at: TodoBoard, key: "waiting" | "running") => todoSections(wording, at).find((section) => section.key === key)?.items.map((one) => one.id);
    const seated = patchedBoard(waiting, [{ list: "queue", item: item(1, { place: place(1, "waiting-seat") }) }])!;

    expect(seated.standing.running).toBe(0);
    expect(under(seated, "waiting")).toEqual([1]);

    const working = patchedBoard(seated, [{ list: "queue", item: item(1, { place: place(1, "working") }) }])!;

    expect(working.standing.running).toBe(1);
    expect(under(working, "waiting")).toEqual([]);
    expect(under(working, "running")).toEqual([1]);
  });

  test("a close that merged moves the line from the running count to the deploying one, never to the waiting one", () => {
    const closing: TodoBoard = { ...board, queue: [item(1, { place: place(1, "closing") })], standing: { ...NO_STANDING, queue: 1, running: 1 } };
    const patched = patchedBoard(closing, [{ list: "queue", item: item(1, { place: place(1, "awaiting-deploy") }) }])!;
    const counts = (at: TodoBoard) => (["running", "deploying", "waiting"] as const).map((tab) => filterCount(at, tab));

    expect(counts(closing)).toEqual([1, 0, 0]);
    expect(counts(patched)).toEqual([0, 1, 0]);
  });

  test("a line that came back as it was hands the very board back", () => {
    expect(patchedBoard(board, [{ list: "queue", item: structuredClone(board.queue[0]!) }])).toBe(board);
  });

  test("a line now in another list, one not in hand, or one whose priority moved asks for the whole board", () => {
    expect(patchedBoard(board, [{ list: "done", item: board.queue[0]! }])).toBeNull();
    expect(patchedBoard(board, [{ list: "queue", item: item(999) }])).toBeNull();
    expect(patchedBoard(board, [{ list: "queue", item: { ...board.queue[0]!, priority: 99 } }])).toBeNull();
  });
});

describe("the row a job is going on for standing first", () => {
  // The queue as the archive hands it over: the run is going on for the third of five rows by
  // the owner's own numbering, which is a number the queue came to hold while it ran.
  const running = item(3, { place: place(3, "working"), status: "running (Job #91)" });
  const held: TodoBoard = {
    queue: [item(1), item(2), running, item(4), item(5)],
    pending: [],
    held: [], merged: [],
    done: [],
    doneTotal: 0, dropped: [], droppedTotal: 0,
    choices: CHOICES,
    standing: NO_STANDING,
    paused: false, deployHold: null
  };

  // The queue section as the panel stands it up.
  function shownOf(board: TodoBoard): TodoItem[] {
    return queueRows(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "all" }));
  }

  test("it stands at the head of the queue, whatever number it holds", () => {
    expect(shownOf(held).map((entry) => entry.id)).toEqual([3, 1, 2, 4, 5]);

    const last = { ...held, queue: [item(1), item(2), item(9, { place: place(9, "working"), priority: 9 })] };

    expect(shownOf(last).map((entry) => entry.id)).toEqual([9, 1, 2]);
  });

  test("the rows under it keep the order the owner gave them", () => {
    expect(shownOf(held).slice(1).map((entry) => entry.id)).toEqual([1, 2, 4, 5]);
    expect(shownOf(held).slice(1).map((entry) => entry.position)).toEqual([1, 2, 4, 5]);
  });

  test("a row wearing the reporting word stays lifted with the running ones until its job has ended", () => {
    const reporting = item(6, { place: place(6, "reporting"), done: true, doneAt: REPORTED, priority: -2, position: 0, status: "done" });

    expect(shownOf({ ...held, done: [reporting] }).map((entry) => entry.id)).toEqual([6, 3, 1, 2, 4, 5]);
    expect(shownOf({ ...held, done: [{ ...reporting, place: place(6, "done") }] }).map((entry) => entry.id)).toEqual([3, 1, 2, 4, 5]);
  });

  test("so do the rows winding down on their way to being held", () => {
    const stopping = item(4, { place: place(4, "stopping"), status: "held", heldAt: NOW, heldKind: "pause" });

    expect(stopping.place.state).toBe("stopping");
    expect(shownOf({ ...held, queue: [item(1), item(2), running, stopping, item(5)] }).map((entry) => entry.id)).toEqual([3, 4, 1, 2, 5]);
  });

  test("a queue with no run going on in it stands exactly as the archive handed it over", () => {
    const idle = { ...held, queue: [item(1), item(2), item(4)] };

    expect(shownOf(idle).map((entry) => entry.id)).toEqual([1, 2, 4]);
    expect(reorderedQueue(idle.queue, 4, 1)).toEqual([4, 1, 2]);
    expect(reorderedQueue(idle.queue, 1, 4)).toEqual([2, 4, 1]);
  });

  test("a row dropped on it lands directly under it", () => {
    const shown = shownOf(held);

    expect(reorderedQueue(shown, 5, 3)).toEqual([3, 5, 1, 2, 4]);
    expect(reorderedQueue(shown, 4, 3)).toEqual([3, 4, 1, 2, 5]);
    expect(reorderedQueue(shown, 1, 3)).toEqual([3, 1, 2, 4, 5]);
  });

  test("nothing at all comes to stand above it, however the drop was aimed", () => {
    const shown = shownOf(held);

    for (const dragged of [1, 2, 4, 5]) {
      for (const over of [1, 2, 3, 4, 5]) {
        const order = reorderedQueue(shown, dragged, over);

        expect(order[0]).toBe(3);
        expect([...order].sort()).toEqual([1, 2, 3, 4, 5]);
      }
    }
  });

  test("a drop that stays clear of it is the drop it always was", () => {
    const shown = shownOf(held);

    expect(reorderedQueue(shown, 5, 1)).toEqual([3, 5, 1, 2, 4]);
    expect(reorderedQueue(shown, 1, 4)).toEqual([3, 2, 4, 1, 5]);
    expect(reorderedQueue(shown, 2, 2)).toEqual([3, 1, 2, 4, 5]);
  });

  test("what a drop saves is the list the section shows, drop after drop", () => {
    let board = held;

    for (const [dragged, over] of [[5, 3], [1, 4], [2, 5], [4, 3], [1, 2]] as const) {
      const order = reorderedQueue(shownOf(board), dragged, over);

      board = boardInOrder(board, order);

      expect(queueOrder(shownOf(board))).toEqual(order);
      expect(board.queue[0]?.id).toBe(3);
      expect(board.queue[0]?.position).toBe(1);
    }
  });
});

describe("how wide the panel may be dragged", () => {
  test("a width between the bounds is kept as it is", () => {
    expect(clampPanelWidth(400)).toBe(400);
    expect(clampPanelWidth(320.4)).toBe(320);
  });

  test("a width outside them is brought back to the nearest bound", () => {
    expect(clampPanelWidth(10)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(4_000)).toBe(PANEL_MAX_WIDTH);
    expect(clampPanelWidth(Number.NaN)).toBeGreaterThanOrEqual(PANEL_MIN_WIDTH);
  });
});

// An outstanding note the work left, and whether it still stands. The unit is the item: such a note
// is prose, so there is nothing inside one a machine could mark, and a note is resolved once every
// part of it is either done since or standing as a TODO row of its own.
describe("whether a finished item's unfinished note still stands", () => {
  const left = "The console side was not touched. Only the script was done.";

  test("an item that left no unfinished note has none to read and none to resolve", () => {
    const row = item(1, { done: true, doneAt: 1_756_800_000 });

    expect(unfinishedState(row)).toBe("none");
    expect(unfinishedLabel(wording, row)).toBeNull();
    expect(canResolve(row)).toBe(false);
  });

  test("an unfinished note nobody has resolved reads as one of the leftovers", () => {
    const row = item(1, { done: true, doneAt: 1_756_800_000, unfinished: left });

    expect(unfinishedState(row)).toBe("open");
    expect(unfinishedLabel(wording, row)).toBe(wording("todo.label.unfinished_open"));
    expect(canResolve(row)).toBe(true);
  });

  test("a resolved unfinished note reads differently and is not resolved a second time", () => {
    const row = item(1, { done: true,
      doneAt: 1_756_800_000,
      unfinished: left,
      rejections: 0,
      unfinishedResolvedAt: 1_756_886_400,
      unfinishedResolution: "Raised as #31." });

    // The words the job wrote are still on the row; what changed is that they are no longer
    // outstanding.
    expect(row.unfinished).toBe(left);
    expect(unfinishedState(row)).toBe("resolved");
    expect(unfinishedLabel(wording, row)).toBe(wording("todo.label.unfinished_resolved"));
    expect(canResolve(row)).toBe(false);
  });
});

// The finished list only grows, so it comes a page at a time. What the panel asks for next, what
// a re-read must not take back, and what the foot of the list says when there is no more.
describe("reaching further back through the finished", () => {
  test("asks for a page more than it holds, until it holds them all", () => {
    expect(nextDoneLimit(0, 90)).toBe(20);
    expect(nextDoneLimit(20, 90)).toBe(40);
    expect(nextDoneLimit(80, 90)).toBe(90);
  });

  test("asks for nothing once it has them all", () => {
    expect(nextDoneLimit(90, 90)).toBeNull();
    expect(nextDoneLimit(0, 0)).toBeNull();
  });

  test("never asks for more than there are", () => {
    expect(nextDoneLimit(15, 18)).toBe(18);
  });
});

describe("a re-read while he is scrolled down", () => {
  test("asks for the run he is holding, so news does not take his pages back", () => {
    expect(keptDoneLimit(60)).toBe(60);
    expect(keptDoneLimit(41)).toBe(60);
  });

  test("asks for a page where he has scrolled nowhere", () => {
    expect(keptDoneLimit(0)).toBe(20);
    expect(keptDoneLimit(7)).toBe(20);
  });
});

describe("the line under the finished list", () => {
  test("says nothing while there is more to come, since more is on its way", () => {
    expect(doneTail(wording, { shown: 20, total: 90, searching: false })).toBeNull();
  });

  test("says how many there were once the end is reached", () => {
    expect(doneTail(wording, { shown: 90, total: 90, searching: false })).toBe(wording("todo.message.done_all_loaded", { n: "90" }));
  });

  test("counts what was found rather than what there is, while something is being searched for", () => {
    expect(doneTail(wording, { shown: 3, total: 3, searching: true })).toBe(wording("todo.message.done_all_found", { n: "3" }));
  });

  test("says nothing for an empty list: the section already says it is empty", () => {
    expect(doneTail(wording, { shown: 0, total: 0, searching: true })).toBeNull();
    expect(doneTail(wording, { shown: 0, total: 0, searching: false })).toBeNull();
  });
});

describe("what a search found", () => {
  test("counts every list, since a search reaches the whole table and not the finished alone", () => {
    expect(searchTally({ queue: [item(1)], pending: [item(2)], held: [], merged: [],
    done: [item(3)], doneTotal: 12, dropped: [], droppedTotal: 0, choices: CHOICES, standing: NO_STANDING, paused: false, deployHold: null })).toBe(14);
  });

  test("is zero where nothing anywhere matched", () => {
    expect(searchTally({ queue: [], pending: [], held: [], merged: [],
    done: [], doneTotal: 0, dropped: [], droppedTotal: 0, choices: CHOICES, standing: NO_STANDING, paused: false, deployHold: null })).toBe(0);
  });

  test("counts the ones behind the page rather than the ones on the screen", () => {
    expect(searchTally({ queue: [], pending: [], held: [], merged: [],
    done: [item(3)], doneTotal: 40, dropped: [], droppedTotal: 0, choices: CHOICES, standing: NO_STANDING, paused: false, deployHold: null })).toBe(40);
  });
});

// Setting an item aside. It is out of the queue and out of the requests waiting on him, and it stands under
// its own section below the queue, where it can be read without being in the way of the work.
describe("an item set aside", () => {
  const aside = item(7, { status: "held", heldAt: 1_756_900_000, heldReason: "not now" });
  const board: TodoBoard = { queue: [item(1)], pending: [item(9, { approved: false, awaitingApproval: true })], held: [aside], merged: [], done: [], doneTotal: 0, dropped: [], droppedTotal: 0, choices: CHOICES, standing: { queue: 1, running: 0, deploy: 0, pending: 1, held: 1, merged: 0 }, paused: false, deployHold: null };

  test("is neither waiting nor waiting on him: it waits on nothing", () => {
    expect(aside.place.state).toBe("held");
    // Its approval is untouched; being set aside is what it is before anything else.
    expect(item(7, { approved: false, status: "held" }).place.state).toBe("held");
  });

  test("stands under its own section below the queue on the all tab, and in no queue row", () => {
    const sections = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "all" });
    const keys = sections.map((section) => section.key);

    expect(keys).toEqual(["pending", "waiting", "running", "deploying", "held", "merged", "done"]);
    expect(keys.indexOf("held")).toBeGreaterThan(keys.indexOf("waiting"));
    expect(sections.find((section) => section.key === "waiting")?.items.map((one) => one.id)).toEqual([1]);
    expect(sections.find((section) => section.key === "held")?.items.map((one) => one.id)).toEqual([7]);
  });

  test("shows under its own chip, so it is one press away rather than lost", () => {
    const sections = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "held" });

    expect(sections.map((section) => section.key)).toEqual(["held"]);
    expect(sections[0]?.items.map((one) => one.id)).toEqual([7]);
  });

  test("shows while something is being searched for: a search that hid it would be lying", () => {
    const keys = todoSections(wording, board, { ...DEFAULT_VIEW, filter: "waiting" }, true).map((s) => s.key);

    expect(keys).toContain("held");
    expect(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "waiting" }).map((s) => s.key)).toEqual(["waiting"]);
  });

  test("is counted in the header even though its rows are not shown", () => {
    expect(todoSummary(wording, board)).toContain(wording("todo.label.summary_held", { n: "1" }));
    expect(todoSummary(wording, { ...board, standing: { ...board.standing, held: 0, merged: 0 } })).not.toContain(wording("todo.label.summary_held", { n: "1" }));
  });

  test("is counted in what a search found, since a search reaches it", () => {
    expect(searchTally(board)).toBe(3);
  });
});

// An item merged into another. Its work is carried by the item it names, so it stands apart from
// the queue and from what is set aside, under a chip of its own, and says where its work went.
describe("an item merged into another", () => {
  const merged = item(8, { mergedInto: 1, mergedAt: 1_756_900_000, mergedIntoTitle: "bundle", approved: true, awaitingApproval: false });
  const board: TodoBoard = {
    queue: [item(1, { mergedFrom: [{ id: 8, title: "original item", done: false }] })],
    pending: [],
    held: [],
    merged: [merged],
    done: [],
    doneTotal: 0, dropped: [], droppedTotal: 0,
    choices: CHOICES,
    standing: { queue: 1, running: 0, deploy: 0, pending: 0, held: 0, merged: 1 },
    paused: false, deployHold: null
  };

  test("is merged, whatever its approval or hold says, and names the item carrying it", () => {
    expect(merged.place.state).toBe("merged");
    expect({ ...merged, heldAt: 1_756_900_000 }.place.state).toBe("merged");
    expect(stateLabel(wording, merged)).toBe(wording("todo.label.merged_into", { id: "1" }));
    expect(stateIcon(merged)).toBe("i-material-symbols-merge");
    expect(stateColour(merged)).toBe("neutral");
  });

  test("once finished with its target it is finished, and still says where its work went", () => {
    const finished = { ...merged, done: true, doneAt: 1_756_950_000 };

    expect(finished.place.state).toBe("merged");
    expect(mergedLine(wording, finished, () => "9/17")).toBe(wording("todo.label.merged_done_since", { since: "9/17", target: "#1 bundle" }));
    expect(mergedLine(wording, merged, () => "9/17")).toBe(wording("todo.label.merged_open_since", { since: "9/17", target: "#1 bundle" }));
    expect(mergedLine(wording, item(3), () => "9/17")).toBeNull();
  });

  test("stands under its own section on the whole list and under its own chip", () => {
    expect(todoSections(wording, board).map((section) => section.key)).toContain("merged");
    expect(todoSections(wording, board, { ...DEFAULT_VIEW, filter: "merged" }).map((section) => section.key)).toEqual(["merged"]);
    expect(todoSections(wording, board, DEFAULT_VIEW).map((section) => section.key)).toContain("merged");
    expect(filterLabel(wording, "merged")).toBe(wording("todo.label.state_merged"));
    expect(isTodoFilter("merged")).toBe(true);
  });

  test("is counted apart from what is set aside, in the header and in a search", () => {
    expect(todoSummary(wording, board)).toBe([wording("todo.label.summary_queue", { n: "1" }), wording("todo.label.summary_merged", { n: "1" })].join(" · "));
    expect(searchTally(board)).toBe(2);
  });
});

describe("how long an item's work took, in the block beside its account", () => {
  function span(kind: TodoSpan["kind"], name: string, seconds: number, over: Partial<TodoSpan> = {}): TodoSpan {
    return { kind, name, seconds, times: 1, tokens: null, ...over };
  }

  const phases = [
    span("phase", "agent run", 1969.8),
    span("phase", "wait", 30),
    span("phase", "ready", 0.2),
    span("phase", "finish", 0.1)
  ];

  function timeline(spans: TodoSpan[], over: Partial<TodoItem> = {}) {
    return todoTimeline(wording, item(1, { seconds: 2000, spans, ...over }));
  }

  // The total of the item below, 2000 seconds, as its block says it.
  const total = wording("todo.label.time_total", { time: wording("common.label.minutes_seconds", { m: "33", s: "20" }) });
  const PHASES = wording("todo.title.time_phases");
  const INSIDE = wording("todo.title.time_inside");

  function bar(spans: TodoSpan[], title: string) {
    return timeline(spans)?.bars.find((one) => one.title === title);
  }

  test("is the whole of it, and how many runs went into it once there is more than one", () => {
    expect(timeline([])?.total).toBe(total);
    expect(timeline([])?.attempts).toBeNull();
    expect(timeline([], { attempts: 3 })?.attempts).toBe(wording("todo.label.time_attempts", { n: "3" }));
  });

  test("names the run by who ran it and on which road, never by one program's name", () => {
    const ran = timeline([...phases, span("tool", "Bash", 10)], { worker: "worker-b", model: "auto", ranOn: { provider: "codex", model: "gpt-5.6-sol", changed: false } });
    const runner = wording("todo.label.runner", { worker: "worker-b", road: "codex/gpt-5.6-sol" });

    expect(ran?.bars[0]?.segments.map((one) => one.label)).toContain(wording("todo.label.phase_run_by", { runner }));
    expect(ran?.bars.map((one) => one.title)).toContain(wording("todo.title.time_inside_by", { runner }));

    const based = timeline(phases, { worker: null, ranOn: { provider: "claude-code", model: "claude-opus-5", changed: false } });

    expect(based?.bars[0]?.segments.map((one) => one.label)).toContain(
      wording("todo.label.phase_run_by", { runner: wording("todo.label.runner", { worker: wording("todo.label.base_worker"), road: "claude-code/claude-opus-5" }) })
    );
  });

  test("divides the item's time into the phases, in the order a job passes through them", () => {
    const bySection = bar(phases, PHASES);

    expect(bySection?.segments.map((one) => one.label)).toEqual([wording("todo.label.phase_wait"), wording("todo.label.phase_run")]);
    expect(bySection?.note).toBeNull();
  });

  test("counts a phase too short to read even though it draws none of it", () => {
    const bySection = bar(phases, PHASES);
    const listed = (bySection?.segments ?? []).reduce((sum, one) => sum + one.seconds, 0);

    // The two phases that round to nothing leave the legend and the bar together, and their
    // share stays in the max, so what is drawn is still each phase's share of the item's whole
    // time and the track is left that much short of full.
    expect(bySection?.max).toBeCloseTo(2000.1, 5);
    expect(bySection?.max ?? 0).toBeGreaterThan(listed);
  });

  test("stands no bar at all where there would be nothing in it to draw", () => {
    // Every phase under the length anybody can read, and every inside span answered the instant
    // it was called: two bars' worth of titles over two empty tracks.
    const nothing = [
      span("phase", "wait", 0.1),
      span("phase", "agent run", 0.2),
      span("tool", "Bash", 0)
    ];

    expect(timeline(nothing)?.bars).toEqual([]);
    expect(timeline(nothing)?.total).toBe(total);
  });

  test("gives the same phase the same colour whichever order the spans arrive in", () => {
    const colourOf = (spans: TodoSpan[], label: string) =>
      (bar(spans, PHASES)?.segments ?? []).find((one) => one.label === label)?.color;

    const run = wording("todo.label.phase_run");

    expect(colourOf(phases, run)).toBe(colourOf([...phases].reverse(), run));
    expect(colourOf(phases, run)).not.toBe(colourOf(phases, wording("todo.label.phase_wait")));
  });

  test("has no phase bar at all for an item whose runs left none", () => {
    expect(timeline([span("tool", "Bash", 10)])?.bars.map((one) => one.title)).toEqual([wording("todo.title.time_inside")]);
  });

  test("drops the wait on a Claude Workflow where the branches it waited on are listed", () => {
    const inside = bar(
      [span("tool", "TaskOutput", 1464, { times: 3 }), span("agent", "branch 1 · build · claude-opus-5", 881)],
      INSIDE
    );

    expect(inside?.segments.map((one) => one.label)).toEqual(["build · Opus 5"]);
    expect(inside?.max).toBe(881);
  });

  test("keeps that wait where there is no branch to stand in its place", () => {
    const inside = bar(
      [span("tool", "TaskOutput", 1464, { times: 3 }), span("tool", "Bash", 101, { times: 23 })],
      INSIDE
    );

    expect(inside?.segments.map((one) => one.label)).toEqual([wording("tool.label.task_output"), wording("tool.label.bash")]);
    expect(inside?.segments[0]?.detail).toBe(wording("todo.label.span_times", { n: "3" }));
  });

  test("says beside the inside bar that what ran side by side is counted twice over", () => {
    expect(bar([span("tool", "Bash", 10)], wording("todo.title.time_inside"))?.note).toBe(wording("todo.message.time_inside_note"));
  });

  test("folds the tail into one segment rather than colouring a dozen short spans", () => {
    const many = ["Bash", "Read", "Edit", "Write", "Grep", "Glob", "ToolSearch"].map((name, at) =>
      span("tool", name, 100 - at)
    );
    const inside = bar(many, INSIDE);

    expect(inside?.segments).toHaveLength(6);
    expect(inside?.segments[5]?.label).toBe(wording("todo.label.time_rest", { n: "2" }));
    // The file search's 95 seconds and the tool search's 94 seconds, added into the one segment that stands for them.
    expect(inside?.segments[5]?.seconds).toBe(189);
    expect(inside?.max).toBe(inside?.segments.reduce((sum, one) => sum + one.seconds, 0));
  });

  test("says the tokens where the span states them, which a Claude Workflow branch does", () => {
    const inside = bar([span("agent", "branch 1 · build · claude-opus-5", 881, { tokens: 143_553 })], INSIDE);

    expect(inside?.segments[0]?.detail).toBe(wording("todo.label.span_tokens", { tokens: "144K" }));
  });

  test("is nothing at all for an item no run has finished", () => {
    expect(todoTimeline(wording, item(1))).toBeNull();
  });

  test("is the total and no bar for an item whose runs are older than the keeping of spans", () => {
    expect(timeline([])?.total).toBe(total);
    expect(timeline([])?.bars).toEqual([]);
  });

  test("reads a length of time the way the script's own --show reads it", () => {
    // One item, one figure: an evening-long item that read 184 minutes 3 seconds here and 3 hours 4 minutes there
    // was two answers to the same question.
    expect(todoTimeline(wording, item(1, { seconds: 11_043, spans: [] }))?.total).toBe(wording("todo.label.time_total", { time: wording("common.label.hours_minutes", { h: "3", m: "4" }) }));
  });
});

// The four phases are bmo-job's own words, written into every span it gathers (its docs/jobs.md, "Where a
// job's time went"), and this module stands them in their order and gives each its colour and its word by them.
describe("the phases this bar draws and the phases bmo-job writes", () => {
  const words = ["wait", "ready", "agent run", "finish"];
  const said = ["phase_wait", "phase_ready", "phase_run", "phase_finish"].map((key) => wording(`todo.label.${key}`));

  test("are the same four words, in the order a job passes through them", () => {
    // Handed in the reverse of the order a job goes through them, so what comes back is this
    // module's own ordering and not the order of the list it was given.
    const spans: TodoSpan[] = [...words]
      .reverse()
      .map((name, at) => ({ kind: "phase", name, seconds: 10 + at, times: 1, tokens: null }));
    const bar = todoTimeline(wording, item(1, { seconds: 100, spans }))?.bars.find((one) => one.title === wording("todo.title.time_phases"));

    expect(bar?.segments.map((one) => one.label)).toEqual(said);
    expect(new Set(bar?.segments.map((one) => one.color)).size).toBe(words.length);
  });
});

// The dialog lays an instruction older than the item's three texts out part by part, as it was written: labelled
// blocks, each fenced as `text` (docs/web.md, the TODO panel's section).
describe("the parts of an item's instruction", () => {
  const block = (label: string, source: string, text: string, fence = "```") => `${label} (${source}):\n${fence}text\n${text}\n${fence}`;
  const filed = [
    block("What the work is", "written by agent-a as it filed the row", "the work"),
    block("What to do", "written by agent-a as it filed the row", "to do\n```\ncode\n```", "````"),
    "The conversation, word for word:",
    block("Instruction as said", "Owner (42), 2026-09-12T20:45:59.000Z, message 5846", "please do it"),
    block("Reply as said", "agent-a, 2026-09-12T20:46:29.000Z", "filed it"),
    block("Conclusion", "written by agent-a as it filed the row", "the conclusion")
  ].join("\n\n");

  test("come in the one reading order, each under its own name", () => {
    expect(instructionParts(wording, filed).map((part) => (part.kind === "block" ? part.label : part.kind))).toEqual([
      "conversation",
      wording("todo.label.part_what"),
      wording("todo.label.part_conclusion"),
      wording("todo.label.part_to_do")
    ]);
  });

  test("keep a fence inside a part as the part's own words", () => {
    const toDo = instructionParts(wording, filed)[3];

    expect(toDo).toEqual({ kind: "block", label: wording("todo.label.part_to_do"), source: "written by agent-a as it filed the row", text: "to do\n```\ncode\n```" });
  });

  test("read the copied messages as one conversation under the line that heads them", () => {
    const talk = instructionParts(wording, filed)[0];

    expect(talk?.kind).toBe("conversation");
    expect(talk?.kind === "conversation" ? talk.title : null).toBe(wording("todo.title.conversation"));
    expect(talk?.kind === "conversation" ? talk.entries.map((entry) => [entry.text, entry.reply]) : null).toEqual([
      ["please do it", false],
      ["filed it", true]
    ]);
  });

  test("stand a block it does not name under its own label, after the named ones", () => {
    const raised = [block("Source unfinished note", "item #5 earlier work, strand 2", "what was left"), block("What the work is", "agent-a", "the work")].join("\n\n");

    expect(instructionParts(wording, raised).map((part) => (part.kind === "block" ? [part.label, part.source] : part.kind))).toEqual([
      [wording("todo.label.part_what"), "agent-a"],
      ["Source unfinished note", "item #5 earlier work, strand 2"]
    ]);
  });

  test("give the owner's own words a title of their own when nothing answered them", () => {
    const [said] = instructionParts(wording, block("Instruction as said", "Owner (42)", "carry on"));

    expect(said?.kind === "conversation" ? said.title : null).toBe(wording("todo.title.instruction_as_said"));
  });

  test("lose no word of an instruction that is not made of parts", () => {
    expect(instructionParts(wording, "an old instruction\n\na second paragraph")).toEqual([
      { kind: "loose", text: "an old instruction" },
      { kind: "loose", text: "a second paragraph" }
    ]);
  });

  test("draw the UTC stamp of a source line in the console's own time", () => {
    expect(readableSource("Owner (42), 2026-09-12T20:45:59.000Z, message 5846")).toBe("Owner (42), 2026-09-13 05:45:59, message 5846");
  });
});

describe("the approval line and the job record of an opened item", () => {
  const recommendation: TodoApproval = { id: 1, kind: "recommendation", caller: "agent-b", at: 1_000 };
  const approval: TodoApproval = { id: 2, kind: "approval", caller: "agent-a", at: 2_000 };
  const cells = (one: TodoItem, approvals: TodoApproval[] | null) =>
    approvalCells(wording, one, approvals, "requester-a").map(({ key, who, at, tone }) => ({ key, who, at, tone }));

  test("names who asked and when, the newest recommendation and the newest approval, each with its moment", () => {
    const older: TodoApproval = { id: 3, kind: "approval", caller: "agent-c", at: 1_500 };
    const asked = item(1, { createdAt: 500, recommended: true });

    expect(cells(asked, [older, approval, recommendation])).toEqual([
      { key: "request", who: "requester-a", at: 500, tone: "given" },
      { key: "recommend", who: "agent-b", at: 1_000, tone: "recommended" },
      { key: "approve", who: "agent-a", at: 2_000, tone: "given" }
    ]);
    expect(approvalCells(wording, asked, [], "requester-a").map(({ label, tip }) => ({ label, tip }))).toEqual([
      { label: wording("todo.label.field_requester"), tip: null },
      { label: wording("todo.label.approval_recommended"), tip: wording("todo.label.approval_recommended_tip") },
      { label: wording("todo.label.approval_given"), tip: null }
    ]);
  });

  test("stands the recommendation only on an item that carries one", () => {
    expect(cells(item(1, { recommended: false }), null).map((cell) => cell.key)).toEqual(["request", "approve"]);
    expect(cells(item(1, { recommended: false }), [approval]).map((cell) => cell.key)).toEqual(["request", "approve"]);
    expect(cells(item(1, { recommended: true }), null)[1]).toEqual({ key: "recommend", who: null, at: null, tone: "quiet" });
  });

  test("says what the item says where nobody approved it, and waits on the record for the rest", () => {
    const awaiting = item(2, { approved: false, awaitingApproval: true });

    // An item awaiting approval says so at once.
    expect(cells(awaiting, null)[1]).toEqual({ key: "approve", who: wording("todo.label.state_pending"), at: null, tone: "awaiting" });
    expect(cells(item(3), null)[1]).toEqual({ key: "approve", who: null, at: null, tone: "quiet" });
    // Once read with nothing in it, an item its labels opened says so.
    expect(cells(item(3), [])[1]).toEqual({ key: "approve", who: wording("todo.label.approved"), at: null, tone: "quiet" });
    expect(cells(item(4, { approved: false, awaitingApproval: false }), [])[1]?.who).toBe(wording("todo.label.opened_unattended"));
    expect(cells(item(5), [{ ...approval, caller: null }])[1]?.who).toBe(wording("todo.label.approval_no_caller"));
  });

  test("say which run is going, that none has run, or nothing where the bars speak", () => {
    expect(jobRecordLine(wording, item(1, { place: place(1, "working"), attempts: 2 }))).toBe(wording("todo.status.running_attempt", { n: "2" }));
    expect(jobRecordLine(wording, item(1))).toBe(wording("todo.status.no_job_yet"));
    expect(jobRecordLine(wording, item(1, { attempts: 1, seconds: 90 }))).toBeNull();
  });
});

// A waiting row whose work order stopped (docs/web.md, the TODO panel's queue).
describe("a row whose work order stopped", () => {
  const stop = (place: { state: "resume" | "passed" | "held"; why: string } | null) => ({ reason: "the run gave no proper answer", place, failures: 2 });

  test("wears the stopped word in the colour that asks to be looked at", () => {
    const stopped = item(4, { stopped: stop(null) });

    expect(stateLabel(wording, stopped)).toBe(wording("todo.label.state_stopped"));
    expect(stateColour(stopped)).toBe("warning");
    // A run going for it again is under way, whatever the order said a moment ago.
    expect(stateLabel(wording, item(4, { place: place(4, "working"), stopped: stop(null) }))).toBe(wording("todo.label.state_working"));
  });

  test("says its place alone on the card, only while it stands at the head of its queue", () => {
    expect(stoppedLine(wording, item(4, { stopped: stop({ state: "resume", why: "Job #7 of the worker is still open" }) }))).toBe(wording("todo.label.queue_place_resume"));
    expect(stoppedLine(wording, item(4, { stopped: stop({ state: "held", why: "held" }) }))).toBe(wording("todo.label.queue_place_held"));
    expect(stoppedLine(wording, item(4, { stopped: stop(null) }))).toBeNull();
    expect(stoppedLine(wording, item(4))).toBeNull();
  });

  test("stands whole in the item's detail: what stopped it, its place with why, and the failures", () => {
    expect(stopDetail(wording, item(4, { stopped: stop({ state: "resume", why: "Job #7 of the worker is still open" }) }))).toEqual({
      reason: "the run gave no proper answer",
      place: wording("todo.label.queue_place_resume"),
      why: "Job #7 of the worker is still open",
      failures: 2
    });
    expect(stopDetail(wording, item(4, { stopped: stop(null) }))).toBeNull();
  });
});

// Why an item in the queue with no job of it under way waits, on the row's own line (docs/web.md, the TODO panel's
// section): the note its orderer left, as it was written, ahead of the reason the agency kept on the item itself.
describe("why an item in the queue waits, on the row's own line", () => {
  test("says the note the orderer left ahead of the code the agency kept, and the code where the note is none", () => {
    const noted = item(5, { place: place(5, "waiting", { wait: { named: null, reason: "the door is fixed first" } }) });

    expect(waitReasonLine(wording, noted)).toBe("the door is fixed first");

    const kept = item(6, { place: place(6, "waiting", { waitReason: "lease-released" }) });

    expect(waitReasonLine(wording, kept)).toBe(wording("todo.label.reason_lease_released"));

    const closing = item(13, { place: place(13, "waiting", { waitReason: "close-wait" }) });

    expect(waitReasonLine(wording, closing)).toBeNull();

    const closingNoted = item(14, { place: place(14, "waiting", { wait: { named: null, reason: "its own note" }, waitReason: "close-wait" }) });

    expect(waitReasonLine(wording, closingNoted)).toBe("its own note");

    const both = item(7, { place: place(7, "waiting", { wait: { named: null, reason: "its own note" }, waitReason: "job-stopped" }) });

    expect(waitReasonLine(wording, both)).toBe("its own note");
  });

  test("says the reason written for a job waiting for its seat, and nothing where none is written", () => {
    const seated = item(15, { place: place(15, "waiting-seat", { wait: { named: null, reason: "after the deploy" } }) });

    expect(waitReasonLine(wording, seated)).toBe("after the deploy");
    expect(waitReasonLine(wording, item(16, { place: place(16, "waiting-seat", { waitReason: "job-stopped" }) }))).toBeNull();
    expect(waitReasonLine(wording, item(17, { place: place(17, "working", { wait: { named: null, reason: "x" } }) }))).toBeNull();
  });

  test("says nothing where the row is not at the queue's waiting, or neither reason stands", () => {
    expect(waitReasonLine(wording, item(8, { place: place(8, "working", { waitReason: "close-wait" }) }))).toBeNull();
    expect(waitReasonLine(wording, item(9, { place: place(9, "waiting") }))).toBeNull();
    expect(waitReasonLine(wording, item(10, { place: place(10, "waiting", { waitReason: "a-code-with-no-word-yet" }) }))).toBeNull();
  });
});

// A running row whose job marked a long wait, or that a deployment waits on (docs/web.md, the TODO
// panel's queue).
describe("a running row standing on a wait", () => {
  const now = 1_790_000_000;
  const waiting = (until: number, target: WaitTarget) =>
    item(5, { place: place(5, "working"), waiting: { what: "judgement round", target, until } });

  test("says what it waits on, the target and what is left of the time it gave", () => {
    expect(waitingLine(wording, waiting(now + 25 * 60, { kind: "unit", name: "bmo-judge-1" }), now))
      .toBe(wording("todo.label.waiting_unit", { what: "judgement round", name: "bmo-judge-1", left: wording("common.label.left_minutes", { n: "25" }) }));
    expect(waitingLine(wording, waiting(now + 3 * 3600, { kind: "pid", pid: 4242 }), now))
      .toBe(wording("todo.label.waiting_pid", { what: "judgement round", pid: "4242", left: wording("common.label.left_hours", { n: "3" }) }));
    expect(waitingOverdue(waiting(now + 60, { kind: "pid", pid: 4242 }), now)).toBe(false);
    expect(waitingLine(wording, item(5, { place: place(5, "working") }), now)).toBeNull();
  });

  test("says the time has passed once it has, in the colour that asks to be looked at", () => {
    const late = waiting(now - 60, { kind: "unit", name: "bmo-judge-1" });

    expect(waitingLine(wording, late, now)).toBe(wording("todo.label.waiting_unit", { what: "judgement round", name: "bmo-judge-1", left: wording("todo.label.waiting_overdue") }));
    expect(waitingOverdue(late, now)).toBe(true);
  });

  test("says a deployment waits on it, and both lines are found by a search", () => {
    const held = item(5, { place: place(5, "working"), deployWaits: true, waiting: { what: "judgement round", target: { kind: "unit", name: "bmo-judge-1" }, until: now + 600 } });
    const fields = todoSearchFields(wording, held, [], now);

    expect(deployWaitsLine(wording, held)).toBe(wording("todo.label.deploy_waits"));
    expect(deployWaitsLine(wording, item(5))).toBeNull();
    expect(fields.find((field) => field.text === wording("todo.label.deploy_waits"))?.shown).toBe(true);
    expect(fields.some((field) => field.text === waitingLine(wording, held, now))).toBe(true);
  });

  test("a held row's reason and the reason its job notices are off are found by a search, as the row shows them", () => {
    const quiet = item(6, { status: "held", heldAt: now, heldReason: "waiting on a decision", noticesOff: { reason: "known", at: now } });
    const shown = todoSearchFields(wording, quiet, [], now).filter((field) => field.shown).map((field) => field.text);

    expect(shown).toContain("waiting on a decision");
    expect(shown).toContain("known");
    expect(todoSearchFields(wording, item(6), [], now).some((field) => field.text === "known")).toBe(false);
  });

  test("a row's condition and the note left beside it are found by a search, and stand outside the row's face", () => {
    const waiting = item(8, {
      place: {
        ...place(8),
        wait: {
          named: "#9,@coder-02",
          reason: "the door is fixed first",
          parts: [
            { kind: "item-end", item: 9, seat: null, at: null, raw: "#9", come: false },
            { kind: "seat", item: null, seat: "coder-02", at: null, raw: "@coder-02", come: false }
          ]
        }
      },
      waitingOn: [{ item: 9, title: "fix the door", state: "working" }]
    });
    const named = `${wording("todo.label.wait_ref_state", { id: 9, title: "fix the door", state: wording("todo.label.state_working") })} ${wording("todo.label.wait_form_end")}`;
    const fields = todoSearchFields(wording, waiting, [], now);

    expect(waitConditionText(wording, waiting)).toBe(`${named} · ${wording("todo.label.wait_form_seat", { seat: "coder-02" })}`);
    // Neither stands on the row's face: the row says its short words, and a row found only here says so under itself.
    expect(fields.find((field) => field.label === wording("todo.label.wait_condition"))?.shown).toBe(false);
    expect(fields.find((field) => field.label === wording("todo.label.wait_note"))?.text).toBe("the door is fixed first");
    // A row waiting on nothing carries neither, so a search finds no empty condition on it.
    expect(waitConditionText(wording, item(8))).toBeNull();
    expect(todoSearchFields(wording, item(8), [], now).filter((field) => field.text !== null).some((field) => field.label === wording("todo.label.wait_condition") || field.label === wording("todo.label.wait_note"))).toBe(false);
    // An agency older than the list answered no parts, which leaves the note alone to say what the item waits on.
    const older = item(8, { place: { ...place(8), wait: { named: "#4483", reason: "the change before this one goes live" } } });

    expect(waitConditionText(wording, older)).toBeNull();
    expect(todoSearchFields(wording, older, [], now).find((field) => field.label === wording("todo.label.wait_note"))?.text).toBe("the change before this one goes live");
  });

  test("the testbed line says a held seat by its own sentence and a wait by the one carrying its place", () => {
    expect(testbedLineKey({ itemId: 5, command: "cargo test", place: null })).toBe("todo.label.testbed_holding");
    expect(testbedLineKey({ itemId: 5, command: "check", place: 3 })).toBe("todo.label.testbed_waiting");
    expect(wording("todo.label.testbed_waiting", { n: "3", command: "check" })).toContain("check");
  });
});

describe("the state tabs' badges", () => {
  test("count each open state out of the whole table, and the all and done tabs carry none", () => {
    expect(filterCount(board, "waiting")).toBe(2);
    expect(filterCount(board, "running")).toBe(1);
    expect(filterCount(board, "pending")).toBe(1);
    expect(filterCount(board, "held")).toBe(0);
    expect(filterCount(board, "all")).toBeNull();
    expect(filterCount(board, "done")).toBeNull();
    // A search narrows the rows, never the badges.
    expect(filterCount({ ...board, queue: [], pending: [] }, "waiting")).toBe(2);
  });
});

describe("sending a row to the back", () => {
  test("is offered to every queue row but the last, and to nothing outside the queue", () => {
    expect(canBottom(board.queue, 1)).toBe(true);
    expect(canBottom(board.queue, 3)).toBe(false);
    expect(canBottom(board.queue, 9)).toBe(false);
  });
});

describe("a review's checks", () => {
  test("a check the pack holds is named in its words, and one it does not stands as its own name", () => {
    expect(reviewCheckLabel(wording, "promises")).toBe(wording("todo.label.review_check_promises"));
    expect(reviewCheckLabel(wording, "decisions")).toBe(wording("todo.label.review_check_decisions"));
    expect(reviewCheckLabel(wording, "unheard-of")).toBe("unheard-of");
  });
});

// The words the item dialog, its row and its work order take from a table keyed by what another
// service answered. A value the table holds reads in the pack's words; one it has never met stands
// under the name it arrived with, so a kind or state a service learns after the console was written
// still opens the screen that shows it (docs/web.md, the TODO panel's section).
const kept = (id: number, kind: TodoReport["kind"]): TodoReport => ({ id, kind, body: "body", actor: "worker-a", at: NOW });

describe("the words of a kind or state another service answered", () => {
  test("every report kind and every review kind the service answers today stands under its own word", () => {
    expect(receivedWord(wording, REPORT_KIND_LABELS, "final")).toBe(wording("todo.label.report_final"));
    expect(receivedWord(wording, REPORT_KIND_LABELS, "progress")).toBe(wording("todo.label.report_progress"));
    expect(receivedWord(wording, REPORT_KIND_LABELS, "held")).toBe(wording("todo.label.report_held"));
    expect(receivedWord(wording, REVIEW_KIND_LABELS, "correction")).toBe(wording("todo.label.review_correction"));
    expect(receivedWord(wording, REVIEW_KIND_LABELS, "accepted")).toBe(wording("todo.label.review_accepted"));
  });

  test("a kind the console has never met stands under the name it arrived with, and says nothing of an error", () => {
    expect(receivedWord(wording, REVIEW_KIND_LABELS, "unheard-of")).toBe("unheard-of");
    expect(receivedWord(wording, REPORT_KIND_LABELS, "unheard-of")).toBe("unheard-of");
  });

  test("the row's report mark names each kind it keeps, an unknown one by its own name", () => {
    const tip = reportsTip(wording, [kept(1, "final"), { ...kept(2, "final"), kind: "unheard-of" as TodoReport["kind"] }]);

    expect(tip).toContain(wording("todo.label.report_final"));
    expect(tip).toContain("unheard-of");
  });
});

// Where an item stands, worn as one face: every place the agency answers, with the word, the colour and the mark
// read off the code alone, and the word the table points at standing in every language of the pack (the agency's
// `docs/api.md`, 「item states」). No screen reads a state out of an item's labels, its job's state or its plan.
describe("the face a place wears", () => {
  // The pack as each language holds it, for the one check that every word the table points at is in it.
  type Labels = { todo: { label: Record<string, string> } };
  const PACKS: [string, Labels][] = [
    ["ko", korean as Labels],
    ["en", english as Labels],
    ["ja", japanese as Labels],
    ["zh-CN", chinese as Labels]
  ];

  // One line for every code, in the order the agency's own judgement reaches them.
  const FACES: [ItemPlaceState, string, PlaceColour, string, boolean][] = [
    ["unread", "todo.label.state_unread", "neutral", "i-material-symbols-help-outline", false],
    ["dropped", "todo.label.state_dropped", "neutral", "i-material-symbols-block", false],
    ["merged", "todo.label.state_merged", "neutral", "i-material-symbols-merge", false],
    ["reporting", "todo.label.state_reporting", "primary", "i-material-symbols-progress-activity", true],
    ["done", "todo.label.state_done", "success", "i-material-symbols-check-circle-outline", false],
    ["stopping", "todo.label.state_stopping", "warning", "i-material-symbols-pause-circle-outline", false],
    ["held", "todo.label.state_held", "neutral", "i-material-symbols-pause-circle-outline", false],
    ["awaiting-approval", "todo.label.state_awaiting_approval", "warning", "i-material-symbols-approval-outline", false],
    ["closing", "todo.label.state_closing", "primary", "i-material-symbols-merge", false],
    ["awaiting-deploy", "todo.label.state_awaiting_deploy", "info", "i-material-symbols-rocket-outline", false],
    ["deploying", "todo.label.state_deploying", "secondary", "i-material-symbols-rocket-launch-outline", false],
    ["waiting-seat", "todo.label.state_waiting_seat", "warning", "i-material-symbols-engineering-outline", false],
    ["waiting-model", "todo.label.state_waiting_model", "warning", "i-material-symbols-memory-outline", false],
    ["starting", "todo.label.state_starting", "primary", "i-material-symbols-progress-activity", true],
    ["reviewing", "todo.label.state_reviewing", "info", "i-material-symbols-rate-review-outline", false],
    ["checking-live", "todo.label.state_checking_live", "primary", "i-material-symbols-visibility-outline", false],
    ["working", "todo.label.state_working", "primary", "i-material-symbols-progress-activity", true],
    ["waiting", "todo.label.state_waiting", "neutral", "i-material-symbols-schedule-outline", false]
  ];

  test("is worn by every code the agency answers, and by no other", () => {
    expect(PLACE_CODES).toEqual(FACES.map(([code]) => code));
  });

  test.each(FACES)("the %s code wears its own word, colour and mark", (code, label, colour, icon, spins) => {
    expect(placeFace(code)).toEqual({ label, colour, icon, spins });
  });

  test("tells the two waits before a run apart from each other and from the work, by mark", () => {
    const seat = placeFace("waiting-seat");
    const model = placeFace("waiting-model");
    const work = placeFace("working");

    expect([seat.icon, model.icon, work.icon].sort()).toEqual(["i-material-symbols-engineering-outline", "i-material-symbols-memory-outline", "i-material-symbols-progress-activity"]);
    expect(seat.spins).toBe(false);
    expect(model.spins).toBe(false);
    expect(work.spins).toBe(true);
  });

  test("wears the word for having read nothing for a code the console has not met, never the code itself", () => {
    const face = placeFace("a-place-another-release-adds");

    expect(face.label).toBe("todo.label.state_unread");
    expect(wording(face.label)).not.toBe("a-place-another-release-adds");
    expect(face.spins).toBe(false);
  });

  test("points at a word every language of the pack holds", () => {
    for (const code of PLACE_CODES) {
      const key = placeFace(code).label.replace("todo.label.", "");
      const missing = PACKS.filter(([, pack]) => (pack.todo.label[key] ?? "").trim() === "").map(([language]) => language);

      expect(missing).toEqual([]);
    }
  });
});

// What a job under way waits for, which the row of the queue says on a line of its own and the opened item lists
// thing by thing (docs/web.md, the TODO panel's section). The agency answers the kind of the wait and its facts, and
// the moment it began in epoch milliseconds; the panel's clock counts in seconds.
describe("what the job under way waits for", () => {
  const BEGIN = (NOW + 60) * 1_000;

  const waiting = (over: Partial<JobWait> = {}): JobWait => ({
    for: "background-work",
    since: BEGIN,
    resting: true,
    seat: null,
    checkout: null,
    service: null,
    question: null,
    parked: null,
    check: null,
    orderer: null,
    owes: null,
    reason: null,
    said: null,
    waits: [],
    ...over
  });

  const thing = (over: Partial<JobWait["waits"][number]> = {}) => ({
    id: "run-a",
    kind: "shell",
    description: "photo test of the album screen",
    command: "bun run shot",
    since: BEGIN,
    lastWroteAt: null,
    passed: null,
    failed: null,
    ...over
  });

  // The moment the wait began, said as the screen says it: the reader's own date and clock.
  const began = wording("todo.label.job_wait_since", { time: waitingMoment(BEGIN) });

  const waitsFor = (over: Partial<JobWait> = {}): TodoItem => item(5, { place: place(5, "working", { job: 91, jobWaiting: waiting(over) }) });

  test("says the kind's own word and how long the wait has stood, and nothing where the job waits on nothing", () => {
    // Half an hour on, then half a minute: the shortest true figure, whole minutes only once a minute has stood.
    expect(jobWaitLine(wording, waitsFor(), NOW + 60 + 1_800)).toBe(
      `${wording("todo.label.job_wait_background")} · ${began} · ${wording("common.label.minutes", { m: 30 })}`
    );
    expect(jobWaitLine(wording, waitsFor({ for: "command" }), NOW + 60 + 30)).toBe(
      `${wording("todo.label.job_wait_command")} · ${began} · ${wording("common.label.seconds", { n: 30 })}`
    );
    expect(jobWaitLine(wording, item(5, { place: place(5, "working", { job: 91 }) }), NOW)).toBeNull();
  });

  test("names the one thing its kind carries, and how many it stands on where the answer names more than it can show", () => {
    expect(jobWaitLine(wording, waitsFor({ for: "seat", seat: "agent-a" }), NOW + 120)).toBe(
      `${wording("todo.label.job_wait_seat")} · agent-a · ${began} · ${wording("common.label.minutes", { m: 1 })}`
    );
    expect(jobWaitLine(wording, waitsFor({ for: "checkout", checkout: "repo-a" }), NOW + 60)).toContain("repo-a");

    const many = waitsFor({ waits: [thing(), thing({ id: "run-b", description: "the whole suite", command: "bun test" })] });

    expect(jobWaitLine(wording, many, NOW + 120)).toBe(
      [
        wording("todo.label.job_wait_background"),
        "photo test of the album screen",
        wording("todo.label.job_wait_parts", { n: 2 }),
        began,
        wording("common.label.minutes", { m: 1 })
      ].join(" · ")
    );
  });

  test("keeps a long command whole in the piece that is cut, with the times in the piece that is not", () => {
    const command = Array.from({ length: 50 }, (_, at) => `echo step-${at}`).join("\n");
    const row = waitsFor({ for: "command", waits: [thing({ description: null, command })] });

    expect(jobWaitPieces(wording, row, NOW + 120)).toEqual({
      lead: `${wording("todo.label.job_wait_command")} · ${command}`,
      tail: `${began} · ${wording("common.label.minutes", { m: 1 })}`
    });
    expect(jobWaitPieces(wording, item(5, { place: place(5, "working", { job: 91 }) }), NOW)).toBeNull();
  });

  test("a report before its supervisor says the review it waits for, who it stands before, and since when", () => {
    const row = waitsFor({ for: "review", check: "promises", orderer: "supervisor-a" });

    expect(jobWaitLine(wording, row, NOW + 60 + 120)).toBe(
      [wording("todo.label.job_wait_review"), "supervisor-a", began, wording("common.label.minutes", { m: 2 })].join(" · ")
    );
  });

  test("an answer the job gave its checkout up for is said by its own word, so the reader knows the seat is free", () => {
    expect(jobWaitLine(wording, waitsFor({ for: "answer", parked: true }), NOW + 60)).toContain(
      wording("todo.label.job_wait_answer_parked")
    );
    expect(jobWaitLine(wording, waitsFor({ for: "answer" }), NOW + 60)).toContain(wording("todo.label.job_wait_answer"));
  });

  test("the opened item lists each thing the wait stands on, in the clock the panel runs on", () => {
    const row = waitsFor({ waits: [thing({ passed: 7, failed: 1, lastWroteAt: (NOW + 2_160) * 1_000 })] });

    expect(jobWaitDetail(wording, row, NOW + 2_460)).toEqual([
      {
        key: "run-a",
        what: "photo test of the album screen",
        detail: [
          wording("todo.label.job_wait_progress", { passed: 7, failed: 1 }),
          wording("todo.label.job_wait_wrote", { time: wording("common.label.minutes", { m: 5 }) }),
          began,
          wording("common.label.minutes", { m: 40 })
        ].join(" · ")
      }
    ]);
    // A wait that names no things leaves nothing to list, and its line carries no count beside it.
    expect(jobWaitDetail(wording, waitsFor(), NOW)).toEqual([]);
    expect(jobWaitDetail(wording, item(5), NOW)).toEqual([]);
  });

  test("is found by a search, in the very words the row shows", () => {
    const row = waitsFor({ for: "checkout", checkout: "repo-a" });
    const line = jobWaitLine(wording, row, NOW + 60);

    expect(todoSearchFields(wording, row, [], NOW + 60).some((field) => field.text === line && field.shown)).toBe(true);
    expect(
      todoSearchFields(wording, item(5, { place: place(5, "working", { job: 91 }) }), [], NOW + 60).some(
        (field) => field.label === wording("todo.label.field_job_wait") && field.text !== null
      )
    ).toBe(false);
  });
});

describe("the chip a held item wears in the side panel's list", () => {
  test("the owner's own hold wears the plain hold word, a wait for an earlier item and a check each their own word, colour and mark", () => {
    expect(heldChip(wording, { kind: null }).label).toBe(wording("todo.label.held_plain"));
    expect(heldChip(wording, { kind: "follow" })).toEqual({
      label: wording("todo.label.held_follow"),
      color: "info",
      icon: "i-material-symbols-hourglass-top"
    });
    expect(heldChip(wording, { kind: "check" })).toEqual({
      label: wording("todo.label.held_check"),
      color: "warning",
      icon: "i-material-symbols-fact-check-outline"
    });
  });
});
