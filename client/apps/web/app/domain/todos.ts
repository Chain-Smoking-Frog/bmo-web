import { DONE_PAGE_SIZE } from "#shared/config";
import { shownInside, spanFace } from "./spans";
import { formatDateClock, formatStamp, remainingText, spanClock, toUnixSeconds } from "bmo-ui/app/domain/time";
import { receivedWord } from "./received-word";
import { heldLabel } from "~/domain/queue-place";
import { queuePlaceWord } from "~/domain/queue-place";
import { jobWaitParts, jobWaitWords } from "#shared/job-wait";
import { heldForDeploy, jobAtWork, jobGoingOn, jobLogStands, jobRunsNow, waitsForDeploy } from "#shared/item-place";
import { waitReasonWords, waitingWords } from "#shared/queue-standing";
import { CONVERSATION_HEAD, instructionSegments, orderedSegments, PART_ORDER, SAID_LABELS } from "#shared/todo-blocks";
import { tokenText } from "./usage";
import { itemRanModel } from "#shared/ran-model";
import { shortModel } from "#shared/model-short";
import { todoModelPlan } from "./todo-models";
import { countText } from "./numbers";
import { stageNameText } from "./stage-kind";

import type { SearchField } from "bmo-ui/shared/search";
import type { HeldItem, ItemPlace, ItemPlaceState, ItemTestbedTurn, JobChosenBy, RoomSummary, TodoAction, TodoApproval, TodoBoard, TodoBoardRow, TodoItem, TodoReport, TodoReview, TodoSpan } from "#shared/types";
import type { JobWaitPart } from "#shared/job-wait";
import type { BarColor } from "bmo-ui/app/domain/bars";
import type { Translate } from "#shared/wording";

export interface TodoSection {
  key: "pending" | "queue" | "held" | "merged" | "dropped" | "done";
  label: string;
  items: TodoItem[];
  // What stands in the section's place when it holds nothing.
  empty: string;
}

// What the filter chips name. A code a row wears only on its way out has no chip of its own, and every code whose
// job is still going on stands under the running one, whatever word that row wears.
export type TodoFilter = "all" | "pending" | "waiting" | "running" | "deploying" | "held" | "merged" | "dropped" | "done";

export interface TodoView {
  filter: TodoFilter;
  conditions: TodoConditions;
}

// What the rows are narrowed to beyond their state, one column of the table each, and null where
// that column is not asked about. They are carried to the archive rather than applied to the rows
// in hand: the finished list comes a page at a time, and narrowing only the page on the screen
// would leave it thin and say nothing about the rows behind it.
export interface TodoConditions {
  // The worker that does a row. A row nobody assigned is the built-in worker's, so asking for
  // that worker by its name finds those rows too.
  worker: string | null;
  // An outstanding note still standing, or one already resolved.
  unfinished: "open" | "resolved" | null;
  // The room a request came from, or NO_ROOM for one filed outside every room.
  chat: string | null;
  requester: string | null;
  // The items waiting on the owner's answer: one of their questions put to a person and not yet settled.
  question: "awaiting" | null;
}

// What the room condition's value is for a request filed outside every room.
export const NO_ROOM = "-";

export const NO_CONDITIONS: TodoConditions = { worker: null, unfinished: null, chat: null, requester: null, question: null };

const CONDITION_KEYS = Object.keys(NO_CONDITIONS) as (keyof TodoConditions)[];

const FILTERS: readonly TodoFilter[] = ["all", "pending", "waiting", "running", "deploying", "held", "merged", "dropped", "done"];

export const DEFAULT_VIEW: TodoView = { filter: "all", conditions: NO_CONDITIONS };

// Every item waiting on the owner's answer in one list: every state, and the question condition alone.
export const AWAITING_VIEW: TodoView = { filter: "all", conditions: { ...NO_CONDITIONS, question: "awaiting" } };

// The place each chip of the panel's state row stands for, in the order work takes them. A chip holds one code of its
// own, except the running one, which holds every code whose job has not ended and the queue's, which holds every wait
// that starts by itself; its word is the word the console wears for a job at work.
const FILTER_PLACES: Record<Exclude<TodoFilter, "all">, ItemPlaceState> = {
  pending: "awaiting-approval",
  waiting: "waiting",
  running: "working",
  deploying: "deploying",
  held: "held",
  merged: "merged",
  dropped: "dropped",
  done: "done"
};

// What each kind of report is called where it is read.
export const REPORT_KIND_LABELS: Record<TodoReport["kind"], string> = {
  final: "todo.label.report_final",
  progress: "todo.label.report_progress",
  held: "todo.label.report_held"
};

// The words an entry of an item's review is headed by, by its kind.
export const REVIEW_KIND_LABELS: Record<TodoReview["kind"], string> = {
  opened: "todo.label.review_opened",
  report: "todo.label.review_report",
  question: "todo.label.review_question",
  answer: "todo.label.review_answer",
  rejection: "todo.label.review_rejection",
  correction: "todo.label.review_correction",
  pass: "todo.label.review_pass",
  escalation: "todo.label.review_escalation",
  ruling: "todo.label.review_ruling",
  accepted: "todo.label.review_accepted"
};

// The words each check of a review is named by; a check the console does not know stands as its own name.
const REVIEW_CHECK_LABELS: Readonly<Record<string, string>> = {
  promises: "todo.label.review_check_promises",
  decisions: "todo.label.review_check_decisions"
};

export function reviewCheckLabel(t: Translate, check: string): string {
  return receivedWord(t, REVIEW_CHECK_LABELS, check);
}

// The row's report mark in words: how many reports the item keeps and of which kinds, in the order they stand.
export function reportsTip(t: Translate, reports: readonly TodoReport[]): string {
  const kinds = [...new Set(reports.map((report) => report.kind))].map((kind) => receivedWord(t, REPORT_KIND_LABELS, kind));

  return [t("todo.label.report_count", { n: reports.length }), kinds.join(", ")].join(" · ");
}

// The line a stopped row carries under its badge: what stopped it, and — while it stands at the head
// of its worker's queue — where it stands and why it is not resumed yet, in the bot's own words.
// The one short line a stopped order at the head of its worker's queue says on its card: its place
// alone — "held, its place to resume". What stopped it and why it waits stand whole in the item's detail
// (stopDetail), and how many times it failed is a badge of its own.
export function stoppedLine(t: Translate, item: TodoItem): string | null {
  const stop = item.stopped;

  return stop === null || stop.place === null ? null : queuePlaceWord(t, stop.place);
}

// A stopped order's stand whole, for the item's detail: what stopped it, its place with why, and the
// failures counted.
export function stopDetail(t: Translate, item: TodoItem): { reason: string | null; place: string; why: string; failures: number } | null {
  const stop = item.stopped;

  return stop === null || stop.place === null
    ? null
    : { reason: stop.reason, place: queuePlaceWord(t, stop.place), why: stop.place.why, failures: stop.failures };
}

// The line a running row carries while its job stands on a long wait it marked: what it waits on,
// the target, and what is left of the time it gave, or that the time has passed.
export function waitingLine(t: Translate, item: TodoItem, now: number): string | null {
  const wait = item.waiting;

  if (wait === null) {
    return null;
  }

  const left = wait.until > now ? remainingText(t, wait.until, now) : t("todo.label.waiting_overdue");

  return wait.target.kind === "unit"
    ? t("todo.label.waiting_unit", { what: wait.what, name: wait.target.name, left })
    : t("todo.label.waiting_pid", { what: wait.what, pid: wait.target.pid, left });
}

// Whether the time a marked wait gave has passed, which the line says in the warning colour.
export function waitingOverdue(item: TodoItem, now: number): boolean {
  return item.waiting !== null && item.waiting.until <= now;
}

// How long a wait has stood, in the shortest true figure: seconds under a minute, whole minutes after. `since` is the
// moment the agency says the wait began, in epoch milliseconds, and `now` the panel's clock in epoch seconds.
function stoodFor(t: Translate, since: number, now: number): string {
  const seconds = Math.max(0, Math.floor(now - since / 1000));

  return seconds < 60 ? t("common.label.seconds", { n: seconds }) : t("common.label.minutes", { m: Math.floor(seconds / 60) });
}

// What the job under way waits for, as the agency answered the kind of it: the kind's own word, the one thing that
// kind names beside it (the agent whose seat, the repository whose checkout, the card service, the words the program
// launched its background work with), how many things it stands on where it stands on more than one, and how long it
// has stood. Null where the job waits on nothing, which is the usual case: the row keeps saying its at-work word
// with no line under it (docs/web.md, the TODO panel's section).
export function jobWaitLine(t: Translate, item: TodoItem, now: number): string | null {
  const wait = jobWaitWords(t, item.place.jobWaiting);

  if (wait === null) return null;

  return [
    wait.head,
    wait.subject,
    wait.parts > 1 ? t("todo.label.job_wait_parts", { n: wait.parts }) : null,
    wait.since === null ? null : t("todo.label.job_wait_since", { time: waitingMoment(wait.since) }),
    wait.since === null ? null : stoodFor(t, wait.since, now)
  ]
    .filter((part): part is string => part !== null && part !== "")
    .join(" · ");
}

// The whole of that wait, thing by thing, for the item's own page, which has room for it: what each thing is beside
// how far its runner says it has come, when its log last grew and how long it has stood. Empty where the wait names no
// things the console could read, which is said by the line above them carrying no count.
export function jobWaitDetail(t: Translate, item: TodoItem, now: number): JobWaitPart[] {
  return jobWaitParts(t, item.place.jobWaiting, {
    elapsed: (since) => stoodFor(t, since, now),
    ago: (at) => stoodFor(t, at, now),
    moment: waitingMoment
  });
}

// A job whose send stands without progress, said on a line of its own under what it waits for: a check it keeps
// failing again over a checkout that did not change is the sharper telling and stands first, with the command, how
// many runs failed that way, how many cases the last one failed, since when, and when a checkout last changed; else the
// plain mark, since when it has stood and for how long. Null where neither mark stands, which is the usual case: a
// working job says nothing beside its at-work word (docs/web.md, the TODO panel's section).
export function jobStuckLine(t: Translate, item: TodoItem, now: number): string | null {
  const looping = item.place.jobLooping;

  if (looping !== null && looping !== undefined) {
    return [
      t("todo.label.job_looping", { runs: looping.runs }),
      looping.command,
      looping.failed === null ? null : t("todo.label.job_looping_failed", { failed: looping.failed }),
      t("todo.label.job_wait_since", { time: waitingMoment(looping.since) }),
      t("todo.label.job_looping_changed", { time: waitingMoment(looping.changedAt) })
    ]
      .filter((part): part is string => part !== null && part !== "")
      .join(" · ");
  }

  const stalled = item.place.jobStalled;

  if (stalled === null || stalled === undefined) return null;

  return [t("todo.label.job_stalled"), t("todo.label.job_wait_since", { time: waitingMoment(stalled.since) }), stoodFor(t, stalled.since, now)].join(" · ");
}

// A moment an item was set to wait for, in the reader's own date and clock to the minute: the seconds of it say
// nothing. Every part that names such a moment reads it here, so the item's window and the board's search say one
// time one way.
export function waitingMoment(at: number): string {
  return formatDateClock(Math.floor(at / 1000));
}

// What an item was set to wait for, in the console's whole reading of it: the parts of the condition the agency
// answer beside where the item stands (`#shared/queue-standing`), each on a line of its own in the window and joined
// here for the search. Nothing where the item carries no wait, or where an agency older than the list answered no
// parts, which leaves the note alone to say what the item waits on.
export function waitConditionText(t: Translate, item: TodoItem): string | null {
  const words = waitingWords(t, item.place.wait, item.waitingOn ?? [], waitingMoment, (state) => placeWordOf(t, state));

  return words === null || words.lines.length === 0 ? null : words.lines.map((one) => one.text).join(" · ");
}

// The line a running row carries while a backlog deployment holds the queue waiting for its job.
export function deployWaitsLine(t: Translate, item: TodoItem): string | null {
  return item.deployWaits ? t("todo.label.deploy_waits") : null;
}

// Why an item in the queue with no job of it under way waits, on the row's own line (docs/web.md, the TODO panel's
// section): the note its orderer left, standing as it was written, ahead of the reason the job service keeps on the
// item at the moment the event that put it in the queue happened, in the console's own words for the code. Null
// wherever the item is at neither `waiting` nor `waiting-seat`, and where neither of the two stands. A job waiting for
// its seat says the note alone.
export function waitReasonLine(t: Translate, item: TodoItem): string | null {
  const state = item.place.state;

  if (state !== "waiting" && state !== "waiting-seat") return null;

  const note = item.place.wait?.reason;

  if (note !== null && note !== undefined) return note;

  if (state === "waiting-seat") return null;

  return waitReasonWords(t, item.place.waitReason);
}

// The sentence of the line a running row carries while its job stands in the testbed's queue: the command holding a
// seat, or its place in its lane's line (docs/web.md, the TODO panel's section). The row fills in the command and
// the place, which turns as it moves up.
export function testbedLineKey(turn: ItemTestbedTurn): string {
  return turn.place === null ? "todo.label.testbed_holding" : "todo.label.testbed_waiting";
}

// How wide the panel may be dragged. Narrower than the first and a row is unreadable; wider
// than the second and the conversation it stands beside is the one that suffers.
export const PANEL_MIN_WIDTH = 260;
export const PANEL_MAX_WIDTH = 640;
export const PANEL_DEFAULT_WIDTH = 320;

// Which codes a job of the item is going on for, which wait on a deployment, which hold is the deployment's rather
// than the item's, and which place has a job's log to open all stand in one shared reading (`#shared/item-place`),
// asked the same way by the queue's counts, the filters, a row's acts and the console's server.
//
// Whether a row stands under the queue's own rest chip, which is the panel's own cut: nothing is being worked on it,
// whether because no job has taken it, because its job is held before its first send for want of a model, because
// it waits on an earlier item or a check, because its change waits for its deployment, or because the console read
// nothing that decides it. A job waiting for its seat has been launched, so it goes on. A hold standing in the queue
// is one the owner did not set: his own stand in the held list.
function inQueueRest(code: ItemPlaceState): boolean {
  return code === "waiting" || code === "waiting-model" || code === "unread" || code === "held" || code === "awaiting-deploy";
}

// The agent a row names (docs/web.md, the TODO panel's section): while a job of it is under way, the agent that job runs
// on, as the agency says; otherwise the agent its `agent` label names. None where neither names one.
export function itemAgent(item: Pick<TodoItem, "agent" | "jobAgent">): string | null {
  return item.jobAgent ?? item.agent;
}

// Whom a row's work goes to when no job of it is under way and it names no agent (docs/web.md, the TODO panel's
// section): a model and the role whose free agent takes it at the launch, the role null where its label names none.
// None while a job runs, which names its own agent, and where the item names an agent, which stands over a model.
export function itemFreeAgent(item: Pick<TodoItem, "agent" | "jobAgent" | "model" | "role">): { role: string | null; model: string } | null {
  if (itemAgent(item) !== null || item.model === null) return null;

  return { role: item.role ?? null, model: item.model };
}

// The chip and its tooltip a row assigned by a model and a role wears in place of an agent's name.
export function freeAgentWords(t: Translate, free: { role: string | null; model: string }): { label: string; tip: string } {
  return free.role === null
    ? { label: t("todo.label.assign_free_any"), tip: t("todo.label.assign_free_any_tip", { model: free.model }) }
    : { label: t("todo.label.assign_free", { role: free.role }), tip: t("todo.label.assign_free_tip", { role: free.role, model: free.model }) };
}

// The model a row wears, short, or whole where `whole` asks for its tooltip (docs/web.md, the TODO panel's section): while a job
// of it runs, the road that run actually took; otherwise the road of the agent the row names, the one its job goes
// out on, or where it names none the model its `model` label names. None where the item names neither yet, since
// nothing chooses a road for it until one is named.
export function itemModel(item: Pick<TodoItem, "id" | "model" | "agent" | "jobAgent" | "worker">, whole = false): string | null {
  const known = todoModelPlan().value;
  const agent = itemAgent(item);
  const named = agent === null ? item.model : (known?.agents[agent] ?? null);
  const road = known?.running[item.id] ?? named;

  return road === null || road === undefined ? null : whole ? road : shortModel(road);
}

// What chose a running job's road, in the pack's words. The value is the agency's to extend, so a value the table
// has no word for is said by the name it arrived with (`~/domain/received-word`).
const CHOSEN_BY_WORDS: Record<JobChosenBy, string> = {
  item: "todo.label.chosen_item",
  forced: "todo.label.chosen_forced",
  pin: "todo.label.chosen_pin",
  order: "todo.label.chosen_order"
};

// The tooltip a row's model chip carries (docs/web.md, the TODO panel's section): the model whole, and while a job of it
// runs, after it what chose that job's road where the agency says. None where it would only repeat the chip.
export function itemModelTip(t: Translate, item: Pick<TodoItem, "id" | "model" | "agent" | "jobAgent" | "worker">): string | null {
  const whole = itemModel(item, true);

  if (whole === null) return null;

  const running = todoModelPlan().value?.running[item.id];
  const chosen = running === undefined ? undefined : todoModelPlan().value?.chosenBy[item.id];

  if (chosen !== undefined) return t("todo.label.model_chosen_by", { model: whole, by: receivedWord(t, CHOSEN_BY_WORDS, chosen) });

  return whole === itemModel(item) ? null : whole;
}

// A waiting row whose only wait is its close; it stays filed under waiting, only its word, mark and colour differ.
function closeWaiting(item: TodoItem): boolean {
  return item.place.state === "waiting" && item.place.waitReason === "close-wait";
}

// The word a row wears: the one word the console has for the place the agency answered, beside the three facts
// that stand outside a place — a work order stopped, the item a merge carried the work into, and who set a hold.
// Where the job works a plan of more than one stage and the row holds the seat of the stage the place names, the
// stage's name stands after the word, and alone while it is worked, as the item window names it. Where the row holds
// no seat, the word carries which stage of how many the job stands in. A one-stage job, a review past its stages for
// the final report, and a place that names no stage stand their word alone. How many times the item has been run is
// not said here: that is history rather than progress.
export function stateLabel(t: Translate, item: TodoItem): string {
  const code = item.place.state;

  // A row waiting because its work order stopped says so: it is not waiting in the queue like the rows
  // around it, and what stopped it is read under the badge.
  if (code === "waiting" && item.stopped !== null) {
    return t("todo.label.state_stopped");
  }

  // An item whose work is done and which only waits for its close is told apart from the other waits.
  if (closeWaiting(item)) return t("todo.label.state_close_wait");

  // A merged row names the item carrying it.
  if (code === "merged") {
    return t("todo.label.merged_into", { id: item.mergedInto! });
  }

  // A held row says who set it aside: a plain hold, the owner's stop, or a hold for failure.
  if (code === "held" || code === "stopping") {
    return heldLabel(t, item.heldKind, code === "stopping");
  }

  const word = t(placeFace(code).label);
  const at = stageAt(item.place);

  if (at === null) return word;

  const seat = item.jobStageSeats?.[at.stage - 1] ?? null;

  if (seat === null) return t("todo.label.state_stage", { state: word, stage: countText(at.stage), stages: countText(at.stages) });

  const named = stageNameText(t, seat);

  return code === "working" ? named : t("todo.label.state_stage_kind_at", { state: word, named });
}

// The stage of how many a place stands in, where it wears one: the work itself, the work read off the running
// system and a report under examination, in a plan of more than one stage, with both numbers whole and the stage
// inside the plan. Any other place, or one whose figures cannot be read, wears none.
function stageAt(place: ItemPlace): { stage: number; stages: number } | null {
  if (!wearsAStage(place.state)) return null;

  const { stage, stages } = place;

  if (stage === null || stages === null || !Number.isInteger(stage) || !Number.isInteger(stages)) return null;
  if (stages < 2 || stage < 1 || stage > stages) return null;

  return { stage, stages };
}

function wearsAStage(code: ItemPlaceState): boolean {
  return code === "working" || code === "checking-live" || code === "reviewing";
}

// The colour that word wears and the mark beside it, both read off the same code the word is read off, so the
// three on one row are one answer. The two marks a fact outside the place chooses stand with the row: a work order
// stopped, and the owner's own stop among the holds.
const SPINNING = "animate-spin motion-reduce:animate-none";

// A hold standing in the queue is no pause: one waiting on an earlier item starts by itself, one waiting on a check
// is looked at by whoever set it. Each wears a colour and a mark of its own, on a row and in the side panel's list.
export type QueuedHold = "follow" | "check";

export const QUEUED_HOLD_FACES: Record<QueuedHold, { colour: PlaceColour; icon: string }> = {
  follow: { colour: "info", icon: "i-material-symbols-hourglass-top" },
  check: { colour: "warning", icon: "i-material-symbols-fact-check-outline" }
};

export function stateIcon(item: TodoItem): string {
  const code = item.place.state;

  if (code === "waiting" && item.stopped !== null) return "i-material-symbols-stop-circle-outline";
  if (closeWaiting(item)) return "i-material-symbols-pending-actions";
  // The owner's own stop wears a raised hand, told apart from a hold at a glance.
  if ((code === "held" || code === "stopping") && item.heldKind === "stop") return "i-material-symbols-back-hand-outline";
  if (code === "held" && (item.heldKind === "follow" || item.heldKind === "check")) return QUEUED_HOLD_FACES[item.heldKind].icon;
  return placeFace(code).icon;
}

// The class a badge's leading icon takes for the row's place: the spin while its run is under way, nothing at rest.
export function stateIconClass(item: TodoItem): string {
  return placeFace(item.place.state).spins ? SPINNING : "";
}

export function stateColour(item: TodoItem): PlaceColour {
  // Waiting because a work order stopped is what anybody reading the row would want to see first.
  if (item.place.state === "waiting" && item.stopped !== null) return "warning";
  if (closeWaiting(item)) return "info";
  if (item.place.state === "held" && (item.heldKind === "follow" || item.heldKind === "check")) {
    return QUEUED_HOLD_FACES[item.heldKind].colour;
  }

  return placeFace(item.place.state).colour;
}

/** The chip a held item wears in the list: the word of its kind of hold, with the colour and mark the TODO row gives the
 * same kind, so a wait that starts by itself and a hold only the owner can lift read apart. */
export function heldChip(t: Translate, item: Pick<HeldItem, "kind">): { label: string; color: PlaceColour; icon: string } {
  const face = item.kind === null ? placeFace("held") : QUEUED_HOLD_FACES[item.kind];

  return { label: heldLabel(t, item.kind, false), color: face.colour, icon: face.icon };
}

// Where an item stands, worn as one face: the word, its colour and its mark, read off the code the agency answers
// the item's place by and from nothing else (its `docs/api.md`, 「item states」). Every screen that says where an
// item stands is worded off this one table, so the list, the item's page and the job's page cannot say two things
// about one item. A wait is told apart from the work it stands outside by its mark as much as by its colour: each
// code wears a mark of its own, and only the work-in-progress mark turns, spun by the codes whose run is under way
// and wear it, since the layer turns no mark of its own accord; a code of work under way that wears a mark of its
// own, the merge's or the eye's, holds it still and says the work goes on by its word and its colour.
export type PlaceColour = "primary" | "secondary" | "info" | "success" | "warning" | "neutral";

export interface PlaceFace {
  // The pack key of the one word this console wears for the code.
  label: string;
  colour: PlaceColour;
  icon: string;
  // Whether the mark turns: the codes whose run is under way.
  spins: boolean;
}

// Every place the agency answers, in the order its own judgement reaches them (its `docs/api.md`, 「item states」).
export const PLACE_CODES: readonly ItemPlaceState[] = [
  "unread",
  "dropped",
  "merged",
  "reporting",
  "done",
  "stopping",
  "held",
  "awaiting-approval",
  "closing",
  "awaiting-deploy",
  "deploying",
  "waiting-seat",
  "waiting-model",
  "starting",
  "reviewing",
  "checking-live",
  "working",
  "waiting"
];

const PLACE_FACES: Record<ItemPlaceState, PlaceFace> = {
  // Having read nothing says nothing of the item, so it wears no state colour of its own: its word and its mark
  // carry that the console could not tell, which keeps a board the agency cannot answer as calm as one at rest.
  unread: { label: "todo.label.state_unread", colour: "neutral", icon: "i-material-symbols-help-outline", spins: false },
  dropped: { label: "todo.label.state_dropped", colour: "neutral", icon: "i-material-symbols-block", spins: false },
  // Work carried into another item, and work ended without being done, are both at rest: their marks tell which.
  merged: { label: "todo.label.state_merged", colour: "neutral", icon: "i-material-symbols-merge", spins: false },
  // The work is done and its report is going out, so it is not finished yet: it wears the run's colour and mark.
  reporting: { label: "todo.label.state_reporting", colour: "primary", icon: "i-material-symbols-progress-activity", spins: true },
  done: { label: "todo.label.state_done", colour: "success", icon: "i-material-symbols-check-circle-outline", spins: false },
  // On its way to being set aside at the owner's word, which the hold's own words tell beside this one.
  stopping: { label: "todo.label.state_stopping", colour: "warning", icon: "i-material-symbols-pause-circle-outline", spins: false },
  held: { label: "todo.label.state_held", colour: "neutral", icon: "i-material-symbols-pause-circle-outline", spins: false },
  "awaiting-approval": { label: "todo.label.state_awaiting_approval", colour: "warning", icon: "i-material-symbols-approval-outline", spins: false },
  // Its examination passed and its commit is being merged: the merge's mark, held still, as every mark but the
  // work-in-progress mark is.
  closing: { label: "todo.label.state_closing", colour: "primary", icon: "i-material-symbols-merge", spins: false },
  // Work already merged stands apart from the queue's own: waiting for its deployment, or being put live by one.
  "awaiting-deploy": { label: "todo.label.state_awaiting_deploy", colour: "info", icon: "i-material-symbols-rocket-outline", spins: false },
  deploying: { label: "todo.label.state_deploying", colour: "secondary", icon: "i-material-symbols-rocket-launch-outline", spins: false },
  // The two waits before a send goes out: the seat it runs on, and the engine its send goes out on. Each is a
  // thing the queue cannot settle by itself, so each warns, and each is told apart from the other by its mark.
  "waiting-seat": { label: "todo.label.state_waiting_seat", colour: "warning", icon: "i-material-symbols-engineering-outline", spins: false },
  "waiting-model": { label: "todo.label.state_waiting_model", colour: "warning", icon: "i-material-symbols-memory-outline", spins: false },
  starting: { label: "todo.label.state_starting", colour: "primary", icon: "i-material-symbols-progress-activity", spins: true },
  // The report is written and stands under its orderer's examination: ahead of the queue, not under anybody's hand.
  reviewing: { label: "todo.label.state_reviewing", colour: "info", icon: "i-material-symbols-rate-review-outline", spins: false },
  // Work past the first stage its plan marks as worked on the running system, read there rather than in a checkout:
  // the eye's mark, held still.
  "checking-live": { label: "todo.label.state_checking_live", colour: "primary", icon: "i-material-symbols-visibility-outline", spins: false },
  working: { label: "todo.label.state_working", colour: "primary", icon: "i-material-symbols-progress-activity", spins: true },
  // In the queue with nobody on it yet, which is the queue's own rest and nothing else.
  waiting: { label: "todo.label.state_waiting", colour: "neutral", icon: "i-material-symbols-schedule-outline", spins: false }
};

/** What the console wears for the place `code`: its word, its colour and its mark. A code the console has not met
 * wears `unread`, the code for having read nothing: a code another service invented has no place among a person's
 * words, so a row that cannot tell says it cannot tell rather than reading the code out loud. */
/** The console's word for a place, in the language the reader speaks: the one table, read aloud. A wait naming an
 * item the console also draws wears this word, the word its own row wears. */
export function placeWordOf(t: Translate, code: ItemPlaceState): string {
  return t(placeFace(code).label);
}

export function placeFace(code: string): PlaceFace {
  // The table is whole for the codes known today; a code another service adds arrives past its type, and the
  // reading of it still has to answer something.
  const known: Partial<Record<ItemPlaceState, PlaceFace>> = PLACE_FACES;

  return known[code as ItemPlaceState] ?? PLACE_FACES.unread;
}

// Where a finished item's outstanding note stands: the item left none, it is still outstanding, or
// it has been resolved. The unit is the note whole — such a note is prose, so marking a piece inside one
// would mean inventing a structure the text has not got; a note is resolved once every part of
// it is either done since or standing as a TODO row of its own.
export type UnfinishedState = "none" | "open" | "resolved";

export function unfinishedState(item: Pick<TodoItem, "unfinished" | "unfinishedResolvedAt">): UnfinishedState {
  if (item.unfinished === null) {
    return "none";
  }

  return item.unfinishedResolvedAt === null ? "open" : "resolved";
}

// What a row's outstanding note reads as, or null where there is none to read. A resolved one is still on
// the row and still says what was left; it is no longer one of the leftovers, and that is the
// difference the word carries.
export function unfinishedLabel(t: Translate, item: TodoItem): string | null {
  const state = unfinishedState(item);

  if (state === "none") {
    return null;
  }

  return state === "open" ? t("todo.label.unfinished_open") : t("todo.label.unfinished_resolved");
}

// Whether this row has an outstanding note to resolve. One already resolved is not resolved again, and an
// item that left none has nothing to resolve — the bot refuses both, and the button is not
// offered for either.
export function canResolve(item: TodoItem): boolean {
  return unfinishedState(item) === "open";
}

// Whether the owner can stop the item now: something of it is in flight — a run, an order under way, or
// an order stopped and waiting in line — and it is not already his stop. A plain hold whose run
// still goes can be turned into one, since the hold alone lets that run finish.
export function canStop(item: TodoItem): boolean {
  return !item.done && item.heldKind !== "stop" && (jobGoingOn(item.place.state) || item.orderActive || item.stopped !== null);
}

// The line a merged item carries: which item it was merged into, and since when. A finished one
// says it was finished with that item, which is where the account of its work is.
export function mergedLine(t: Translate, item: TodoItem, formatStamp: (at: number) => string): string | null {
  if (item.mergedInto === null) {
    return null;
  }

  const target = `#${item.mergedInto}${item.mergedIntoTitle === null ? "" : ` ${item.mergedIntoTitle}`}`;

  if (item.mergedAt === null) {
    return item.done ? t("todo.label.merged_done", { target }) : t("todo.label.merged_open", { target });
  }

  const since = formatStamp(item.mergedAt);

  return item.done ? t("todo.label.merged_done_since", { since, target }) : t("todo.label.merged_open_since", { since, target });
}

// The line a held item carries: since when, as which kind, and why. A hold given no reason left no report to read its
// time off, so it says its kind alone.
export function heldLine(t: Translate, item: TodoItem, formatStamp: (at: number) => string): string | null {
  if (!setAside(item)) {
    return null;
  }

  const kind = heldLabel(t, item.heldKind, false);

  if (item.heldAt === null) {
    return kind;
  }

  const since = formatStamp(item.heldAt);

  return item.heldReason === null
    ? t("todo.label.held_since", { since, kind })
    : t("todo.label.held_since_reason", { since, kind, reason: item.heldReason });
}

// The line a dropped item carries: why it was dropped, the note its drop was made with. Null for every other row, and for
// a drop that carried no note.
export function droppedLine(t: Translate, item: TodoItem): string | null {
  return item.place.state === "dropped" && item.dropReason !== null ? t("todo.label.dropped_reason", { reason: item.dropReason }) : null;
}

// The line an item whose job notices are off carries: why, and in the opened item since when as well. Null while they
// are on.
export function noticesOffLine(t: Translate, item: TodoItem, formatStamp?: (at: number) => string): string | null {
  const off = item.noticesOff;

  if (off === null) return null;

  return formatStamp === undefined
    ? t("todo.label.notices_off", { reason: off.reason })
    : t("todo.label.notices_off_since", { since: formatStamp(off.at), reason: off.reason });
}

// Whether an item's job notices can be switched off or on: every item not finished or merged, since a finished one
// sends none (docs/web.md, the TODO panel's section).
export function canSwitchNotices(item: TodoItem): boolean {
  return !item.done && item.mergedInto === null;
}

export function filterLabel(t: Translate, filter: TodoFilter): string {
  return filter === "all" ? t("common.label.all") : t(placeFace(FILTER_PLACES[filter]).label);
}

export function todoFilters(): TodoFilter[] {
  return [...FILTERS];
}

export function isTodoFilter(value: unknown): value is TodoFilter {
  return typeof value === "string" && (FILTERS as readonly string[]).includes(value);
}

// How many conditions are set.
export function conditionCount(conditions: TodoConditions): number {
  return CONDITION_KEYS.filter((key) => conditions[key] !== null).length;
}

// The conditions out of anything that claims to be them — a stored view or a request's query —
// with whatever is not one of their values dropped rather than trusted.
export function conditionsOf(value: unknown): TodoConditions {
  const held = value === null || typeof value !== "object" ? {} : (value as Record<string, unknown>);
  const text = (raw: unknown): string | null => (typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null);
  const unfinished = text(held.unfinished);
  const chat = text(held.chat);

  return {
    worker: text(held.worker),
    unfinished: unfinished === "open" || unfinished === "resolved" ? unfinished : null,
    chat: chat === NO_ROOM || (chat !== null && /^-?\d+$/.test(chat)) ? chat : null,
    requester: text(held.requester),
    question: text(held.question) === "awaiting" ? "awaiting" : null
  };
}

// The conditions as a request's query carries them: only the ones that are set.
export function conditionQuery(conditions: TodoConditions): Record<string, string> {
  return Object.fromEntries(
    CONDITION_KEYS.flatMap((key) => (conditions[key] === null ? [] : [[key, conditions[key] as string]]))
  );
}

// The order they stand in: what waits on the owner first, because it is the only part that
// asks anything of him; then the queue itself; then what was lately done. A filter drops the
// sections whose state it does not name, so what is left is only what he asked to see.
//
// The queue's own order is the pin and then the owner's numbering: a row a job is going on for
// stands at the head, and under it the rest by priority and then by item number.
//
// An item that is reporting is done, so the archive hands it over among the finished; here it
// is lifted back into the queue. Its run is still going and the row must not move out from
// under whoever is watching it — it goes on standing where its priority puts it, which is where
// it stood all the while it ran, and no pin lifts it.
// The sections of the board, in the order they stand in: what waits on the owner, the queue, what
// is set aside, what another row carried, and what is finished. What each is called and what it
// says when it is empty is settled here, because the panel stands the same titles whether the rows
// have arrived or not.
//
// `waiting` is how many placeholders stand under a title while the board is still being read. It is
// what that section ordinarily holds rather than a guess at the answer: a placeholder run longer
// than the rows that land leaves the panel to collapse under the reader.
const SECTIONS: { key: TodoSection["key"]; label: string; empty: string; waiting: number }[] = [
  { key: "pending", label: "todo.title.section_pending", empty: "todo.message.section_pending_empty", waiting: 1 },
  { key: "queue", label: "todo.title.section_queue", empty: "todo.message.section_queue_empty", waiting: 3 },
  { key: "held", label: "todo.title.section_held", empty: "todo.message.section_held_empty", waiting: 2 },
  { key: "merged", label: "todo.title.section_merged", empty: "todo.message.section_merged_empty", waiting: 2 },
  { key: "dropped", label: "todo.title.section_dropped", empty: "todo.message.section_dropped_empty", waiting: 2 },
  { key: "done", label: "todo.title.section_done", empty: "todo.message.section_done_empty", waiting: 3 }
];

// One section's title standing before its rows have arrived, and how many placeholder rows stand
// under it.
export interface TodoWaitingSection {
  key: TodoSection["key"];
  // Null where nothing can be said about which section the rows will fall into, and the run of
  // placeholders stands on its own.
  label: string | null;
  rows: number;
}

// What the panel stands while the board is being read for the first time. A section's title says
// nothing that has to be fetched, so it is drawn at once and only the rows under it are
// placeholders; which titles stand is what the filter already decides.
//
// Under a condition it is the board that decides which sections stand at all, and that cannot be
// known before it arrives. Standing every title and taking most of them away again would move the
// panel under the reader, so one run of placeholders stands unnamed instead.
export function todoWaitingSections(t: Translate, view: TodoView = DEFAULT_VIEW, searching: boolean = false): TodoWaitingSection[] {
  if (conditionCount(view.conditions) > 0) {
    return [{ key: "queue", label: null, rows: 4 }];
  }

  return SECTIONS
    .filter((section) => holdsFilter(section.key, view.filter, searching))
    .map((section) => ({ key: section.key, label: t(section.label), rows: section.waiting }));
}

export function todoSections(
  t: Translate,
  board: TodoBoard,
  view: TodoView = DEFAULT_VIEW,
  // Whether something is being looked for. What is set aside is out of the way by default, but a
  // search is deliberate looking: hiding a row he is searching for would make the search lie
  // about what the table holds.
  searching: boolean = false
): TodoSection[] {
  const reporting = reportingOf(board);
  const held: Record<TodoSection["key"], TodoItem[]> = {
    pending: board.pending,
    queue: queueWith(board.queue, reporting),
    held: board.held,
    merged: board.merged,
    dropped: board.dropped,
    done: board.done.filter((item) => item.place.state !== "reporting")
  };

  const shown = SECTIONS
    .filter((section) => holdsFilter(section.key, view.filter, searching))
    .map((section) => ({ key: section.key, label: t(section.label), empty: t(section.empty), items: held[section.key] }))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => shownBy(item.place.state, view.filter, section.key))
    }));

  // Under a condition an empty section is the ordinary case rather than news — an outstanding note is only ever
  // on a finished row — so only the sections that hold something stand.
  return conditionCount(view.conditions) === 0 ? shown : shown.filter((section) => section.items.length > 0);
}

// One stretch of an item's time as a bar shows it: what it is called, what the legend says
// after the clock, how long it was and the colour it is drawn in.
export interface TimeSegment {
  label: string;
  detail: string | null;
  seconds: number;
  color: BarColor;
}

// One bar and what it is a bar of. The max is what the widths are shares of, and it is the
// bar's own rather than the item's: only one of these bars divides the item's time, and a bar
// whose parts overlap says so in its note instead of pretending to a whole.
export interface TimeBar {
  title: string;
  note: string | null;
  max: number;
  segments: TimeSegment[];
}

// How long the item took, as the block beside its account reads it: the whole of the time, how
// many runs went into it, and the bars that break it down.
export interface TodoTime {
  total: string;
  attempts: string | null;
  bars: TimeBar[];
}

// What each phase is drawn in, and the order the phases stand in — the order a job goes
// through them, not the order of their lengths, because a partition read out of sequence is
// harder to read than a list. A phase is the same colour on every item, so the shape of one
// item's bar can be compared with another's at a glance.
// The phases are named by bmo-job as it records them (bmo-job's docs/jobs.md, 「Where a job's time went」): the
// wait for the checkout's lock, getting ready, the run and finishing. The names are data it is matched on,
// each said by the pack's word for it; a phase it does not know stands under its own name, last.
const PHASES: readonly { name: string; color: BarColor; label: string }[] = [
  { name: "wait", color: "neutral", label: "todo.label.phase_wait" },
  { name: "ready", color: "info", label: "todo.label.phase_ready" },
  { name: "agent run", color: "primary", label: "todo.label.phase_run" },
  { name: "finish", color: "success", label: "todo.label.phase_finish" }
];

const PHASE_ORDER = PHASES.map((phase) => phase.name);

// The phase the agent's own run is, which names who ran it where that is known.
const RUN_PHASE = "agent run";

// The colours the inside bar runs through, in order. Nothing here is red: these segments are
// what the work went to, and a red one would read as something having gone wrong.
const INSIDE_COLORS: BarColor[] = ["primary", "info", "success", "warning", "secondary"];

// How many of the things inside the run get a segment of their own. Past this the tail is
// short spans in a panel a few hundred pixels wide, where another colour says less than one
// segment saying how many were folded into it.
const INSIDE_SHOWN = 5;

// A phase whose seconds round to nothing is left out of the legend: it took no time anybody
// can read, and a row saying 0 seconds is a row spent on nothing. Its width stays in the bar's max,
// so the bar goes on being the whole of the item's time.
const READABLE_SECONDS = 0.5;

// How long the item took and what the time went to, for the block that stands under the
// account of it. An item no run has finished has none of this — a nought would read as work
// that took no time — and an item whose runs are older than the keeping of spans has the total
// with no bar under it, which is an answer of its own.
export function todoTimeline(t: Translate, item: TodoItem): TodoTime | null {
  if (item.seconds === null) {
    return null;
  }

  return {
    total: t("todo.label.time_total", { time: spanClock(t, item.seconds) }),
    // Every run of the item is in that total, the ones that failed included, so a total made of
    // more than one says how many it is made of.
    attempts: item.attempts > 1 ? t("todo.label.time_attempts", { n: item.attempts }) : null,
    // A bar with nothing to draw is a title over an empty track, which says less than no bar at
    // all: an item whose every phase rounds under a second has one, and so has one whose inside
    // spans were all answered the instant they were called.
    bars: [phaseBar(t, item.spans, runnerOf(t, item)), insideBar(t, item.spans, runnerOf(t, item))].filter(
      (bar): bar is TimeBar => bar !== null && bar.segments.length > 0 && bar.max > 0
    )
  };
}

// Who ran the item's work and on which road, as the run's phase and the bar inside it name it: its worker — the base
// worker where it names none — and the provider and model its work last went out on; null before any run went out.
function runnerOf(t: Translate, item: TodoItem): string | null {
  const ran = itemRanModel(item.model, item.ranOn);

  if (item.ranOn === null || ran === null) return null;

  return t("todo.label.runner", { worker: item.worker ?? t("todo.label.base_worker"), road: ran.shown });
}

// The bar that divides the item's time: the phases, in the order a job passes through them.
// They are a true partition of what the total counts, so the widths mean exactly what they look
// like and the bar needs no word of warning under it.
function phaseBar(t: Translate, spans: TodoSpan[], runner: string | null): TimeBar | null {
  const phases = spans.filter((span) => span.kind === "phase");

  if (phases.length === 0) {
    return null;
  }

  return {
    title: t("todo.title.time_phases"),
    note: null,
    max: totalSeconds(phases),
    segments: [...phases]
      .sort((left, right) => phaseAt(left.name) - phaseAt(right.name))
      .filter((phase) => phase.seconds >= READABLE_SECONDS)
      .map((phase) => {
        const known = PHASES.find((one) => one.name === phase.name);

        const label = known === undefined ? phase.name : known.name === RUN_PHASE && runner !== null ? t("todo.label.phase_run_by", { runner }) : t(known.label);

        return { ...segment(t, phase, known?.color ?? "neutral"), label };
      })
  };
}

// The bar of what happened inside the run: the tools it called and the branches it opened,
// longest first, with the tail folded into one segment. These ran side by side and each counts
// its own seconds, so they are shares of one another rather than of the job — which is why the
// max is their own sum and why the bar says as much on the screen.
function insideBar(t: Translate, spans: TodoSpan[], runner: string | null): TimeBar | null {
  const inside = shownInside(spans.filter((span) => span.kind !== "phase")).sort(
    (left, right) => right.seconds - left.seconds
  );

  if (inside.length === 0) {
    return null;
  }

  const shown = inside.slice(0, INSIDE_SHOWN);
  const tail = inside.slice(INSIDE_SHOWN);
  const segments = shown.map((span, at) => segment(t, span, INSIDE_COLORS[at % INSIDE_COLORS.length] ?? "primary"));

  if (tail.length > 0) {
    segments.push({ label: t("todo.label.time_rest", { n: tail.length }), detail: null, seconds: totalSeconds(tail), color: "neutral" });
  }

  return {
    title: runner === null ? t("todo.title.time_inside") : t("todo.title.time_inside_by", { runner }),
    note: t("todo.message.time_inside_note"),
    max: totalSeconds(segments),
    segments
  };
}

function segment(t: Translate, span: TodoSpan, color: BarColor): TimeSegment {
  return { label: spanFace(t, span), detail: spanDetail(t, span), seconds: span.seconds, color };
}

// What the legend says after the clock, or nothing where the span has nothing more to say: how
// many calls the seconds are added over, and the tokens for the one kind of span that states
// them.
function spanDetail(t: Translate, span: TodoSpan): string | null {
  const parts = [
    span.times > 1 ? t("todo.label.span_times", { n: span.times }) : null,
    span.tokens === null ? null : t("todo.label.span_tokens", { tokens: tokenText(span.tokens) })
  ].filter((part): part is string => part !== null);

  return parts.length === 0 ? null : parts.join(" · ");
}

// Where a phase stands in the run. A phase this list does not name is one nobody has met, and
// it goes last rather than being dropped: it is still time the item took.
function phaseAt(name: string): number {
  const at = PHASE_ORDER.indexOf(name);

  return at === -1 ? PHASE_ORDER.length : at;
}

function totalSeconds(spans: readonly { seconds: number }[]): number {
  return spans.reduce((sum, span) => sum + span.seconds, 0);
}

// One thing said in the conversation an item was filed from: which side said it, where the words
// came from, and the words.
export interface InstructionEntry {
  label: string;
  source: string;
  text: string;
  reply: boolean;
}

// A part of an item's instruction as the dialog lays it out: one of the parts somebody wrote under
// its own name, the conversation both sides of it, or a stretch that is not a part at all — the
// whole of an instruction older than parts.
export type InstructionPart =
  | { kind: "block"; label: string; source: string; text: string }
  | { kind: "conversation"; title: string; entries: InstructionEntry[] }
  | { kind: "loose"; text: string };

// The instruction in the parts the dialog gives each a place of its own, in the one order an item
// is read in wherever it is read. The names are the instruction's own and nothing is renamed; the
// order is the shared one, so a row written before that order was settled lays out here exactly as
// a row written after it does. The copied messages standing one after another are read as one
// conversation, and the line that heads them becomes that conversation's title instead of a
// paragraph of its own.
// The labels of the blocks bmo-job writes in every item, each said by the pack's word for it; any other
// label is the words of whoever wrote the block and stands as written.
const BLOCK_LABELS: Record<string, string> = {
  [PART_ORDER[0]]: "todo.label.part_what",
  [PART_ORDER[1]]: "todo.label.part_conclusion",
  [PART_ORDER[2]]: "todo.label.part_to_do"
};

function blockLabel(t: Translate, label: string): string {
  const key = BLOCK_LABELS[label];

  return key === undefined ? label : t(key);
}

export function instructionParts(t: Translate, instruction: string): InstructionPart[] {
  const parts: InstructionPart[] = [];
  let talk: { kind: "conversation"; title: string; entries: InstructionEntry[] } | null = null;
  let headed = false;

  for (const segment of orderedSegments(instructionSegments(instruction))) {
    if (segment.label === null) {
      talk = null;

      if (segment.text === CONVERSATION_HEAD) {
        headed = true;
        continue;
      }

      headed = false;
      parts.push({ kind: "loose", text: segment.text });
      continue;
    }

    const reply = segment.label === SAID_LABELS.reply;

    if (reply || segment.label === SAID_LABELS.instruction) {
      if (talk === null) {
        talk = { kind: "conversation", title: "", entries: [] };
        parts.push(talk);
      }

      talk.entries.push({ label: segment.label, source: segment.source, text: segment.text, reply });
      talk.title = headed || talk.entries.some((entry) => entry.reply) ? t("todo.title.conversation") : t("todo.title.instruction_as_said");
      continue;
    }

    talk = null;
    headed = false;
    parts.push({ kind: "block", label: blockLabel(t, segment.label), source: segment.source, text: segment.text });
  }

  return parts;
}

// A part's source line as the console reads it. The instruction stamps each message in UTC so the
// record means one thing wherever it is read; on this screen every other moment is Seoul's, so
// the stamp is drawn the way the rest are.
export function readableSource(source: string): string {
  return source.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, (stamp) =>
    formatStamp(toUnixSeconds(Date.parse(stamp)))
  );
}

// What the job record says where the time bars have nothing to draw yet: the run that is going,
// counted among the runs, or that no job has run at all. A place that stays blank says nothing,
// and the reader cannot tell a record that is empty from one that failed to load.
export function jobRecordLine(t: Translate, item: TodoItem): string | null {
  if (jobGoingOn(item.place.state)) {
    return t("todo.status.running_attempt", { n: item.attempts });
  }

  return item.seconds === null ? t("todo.status.no_job_yet") : null;
}

/** One pair of an item's approval line, as the modal's head stands it. */
export interface ApprovalCell {
  key: "request" | "recommend" | "approve";
  label: string;
  // Who gave it, or the words standing where nobody did; null while the pair waits on the approvals being read.
  who: string | null;
  // When it was given, where somebody gave it.
  at: number | null;
  tone: "given" | "recommended" | "awaiting" | "quiet";
  // What its tooltip says, where the name alone could be misread.
  tip: string | null;
}

// The approval line in an item's modal head (docs/web.md, the TODO modal): who asked and when, the latest
// recommendation where the item carries one and the latest approval. The approvals are null until they are first read,
// and the pairs that wait on them say so; what the item itself says stands at once, whether it was recommended among it.
export function approvalCells(t: Translate, item: TodoItem, approvals: readonly TodoApproval[] | null, requester: string): ApprovalCell[] {
  const latest = (kind: TodoApproval["kind"]): TodoApproval | null =>
    (approvals ?? []).filter((one) => one.kind === kind).reduce<TodoApproval | null>((newest, one) => (newest === null || one.at > newest.at ? one : newest), null);
  const given = (one: TodoApproval, tone: ApprovalCell["tone"]): Pick<ApprovalCell, "who" | "at" | "tone"> => ({
    who: one.caller ?? t("todo.label.approval_no_caller"),
    at: one.at,
    tone
  });
  const waiting = { who: null, at: null, tone: "quiet" } as const;
  const recommendation = latest("recommendation");
  const approval = latest("approval");

  const recommended: ApprovalCell[] = !item.recommended
    ? []
    : [{ key: "recommend", label: t("todo.label.approval_recommended"), tip: t("todo.label.approval_recommended_tip"), ...(recommendation !== null ? given(recommendation, "recommended") : waiting) }];
  const approved =
    approval !== null ? given(approval, "given")
    : item.awaitingApproval ? { who: t("todo.label.state_pending"), at: null, tone: "awaiting" as const }
    : approvals === null ? waiting
    : { who: item.approved ? t("todo.label.approved") : t("todo.label.opened_unattended"), at: null, tone: "quiet" as const };

  return [
    { key: "request", label: t("todo.label.field_requester"), who: requester, at: item.createdAt, tone: "given", tip: null },
    ...recommended,
    { key: "approve", label: t("todo.label.approval_given"), tip: null, ...approved }
  ];
}

// Where a request came from, for a row waiting on the owner: the room and the person who asked.
export function requesterLine(item: TodoItem, rooms: RoomSummary[]): string {
  const room = rooms.find((candidate) => candidate.chatId === item.chatId);
  const where = item.chatId === null ? null : (room?.title ?? String(item.chatId));

  return where === null ? item.requester : `${where} · ${item.requester}`;
}

// Whether an item can go further in that direction: the first of the queue cannot go up and
// the last cannot go down, and nothing outside the queue moves at all.
export function canMove(queue: TodoItem[], id: number, direction: "up" | "down"): boolean {
  const at = queue.findIndex((item) => item.id === id);

  if (at === -1) {
    return false;
  }

  return direction === "up" ? at > 0 : at < queue.length - 1;
}

// Whether sending it to the front would move it at all: the one already standing there has
// nowhere to go, and neither has an item that is not in the queue.
export function canTop(queue: TodoItem[], id: number): boolean {
  return canMove(queue, id, "up");
}

// Whether an item stands set aside now, by a hold or a stop, the one still winding down included. An item its own job
// holds until its commit goes live is not: that hold is the deployment's to let go (docs/web.md, the TODO panel's
// section).
export function setAside(item: TodoItem): boolean {
  return item.place.state === "held" || item.place.state === "stopping";
}

// Whether an item can be set aside: one past approval, in the queue and not already held in any way. bmo-job moves
// `open` and `leased` to `held` and a `draft` nowhere but `open` (its docs/api.md, 「States and moves」).
export function canHold(item: TodoItem): boolean {
  return item.place.state !== "awaiting-approval" && !setAside(item) && !heldForDeploy(item.status, item.place.state) && !item.done && item.mergedInto === null;
}

// What a row's own menu offers, in the order it stands them (docs/web.md, the TODO panel's section): the
// running job's log, then each act the row's state allows, the same acts the opened item allows. A
// finished or merged row is acted on by nobody, so it offers nothing and opens no menu.
export type RowVerb = "log" | "approve" | "hold" | "release" | "top" | "append" | "drop";

export function rowVerbs(item: TodoItem, queue: TodoItem[]): RowVerb[] {
  const code = item.place.state;

  if (code === "done" || code === "reporting" || code === "merged") {
    return [];
  }

  const aside = setAside(item);
  // Its job's log stands while one runs, and once the job ended with its commit still on its way live; a line no
  // job ever ran for has none to open.
  const verbs: RowVerb[] = jobLogStands(item.place) ? ["log"] : [];

  if (code === "awaiting-approval") verbs.push("approve");
  if (aside) verbs.push("release");
  if (canHold(item)) verbs.push("hold");
  if (!aside && code !== "awaiting-approval" && canTop(queue, item.id)) verbs.push("top");
  verbs.push("append");
  // What takes something away comes last: the row itself, which every row the menu opens on may lose.
  verbs.push("drop");

  return verbs;
}

// Whether sending it to the back would move it at all: the last of the queue is already there.
export function canBottom(queue: TodoItem[], id: number): boolean {
  return canMove(queue, id, "down");
}

// What a press sends beside its verb and the item: the direction of a move, the note an approval
// carries, the reason for a hold, a stop or a resolution, the worker assigned, or whether the item
// runs as a co-work. A verb sends only the field it has.
export interface TodoActFields {
  direction?: "up" | "down";
  note?: string;
  why?: string;
  worker?: string | null;
  model?: string;
  role?: string;
  agent?: string;
}

// Which one button is waiting, in the one name the panel holds it under. A press belongs to the
// item, the verb and the direction together: approve and save-comment are the same verb under two
// labels and never stand at once, while up and down are one verb in two directions and do
// stand at once, so the direction is part of the name and the label is not.
export function busyKey(id: number, action: TodoAction, direction?: "up" | "down"): string {
  return `${id}:${action}:${direction ?? ""}`;
}

// Whether one of the presses now running keeps this button from being pressed. Each button waits
// on its own, so an arrow and a save on one row, or the same button on two rows, run side by side
// and neither is held. The one press that cannot be taken back is what is kept apart: discard
// takes the item off the table outright, so it is not offered while anything else on its row is
// running, and nothing else on that row is offered while it runs. Nothing further is held — a row
// holds back its own buttons and no other row's.
export function busyBlocks(busy: ReadonlySet<string>, id: number, action: TodoAction): boolean {
  const dropping = busyKey(id, "drop");

  if (action !== "drop") {
    return busy.has(dropping);
  }

  return [...busy].some((key) => key !== dropping && rowOf(key) === id);
}

// Which rows carry a drag handle: one that is waiting in the queue and nothing else. A row a
// job is going on for has already been launched, one waiting for its seat among them, so where it
// stands decides nothing any more and the pin is what stands it where it stands; a row wearing
// reporting is finished and only standing in the queue while its report goes out; and a finished
// row or one waiting on the owner is not in the queue at all, an unapproved request having no
// place in the order until he approves it.
export function canDrag(item: TodoItem, view: TodoView = DEFAULT_VIEW, searching: boolean = false): boolean {
  return !dragBlocked(view, searching) && inQueueRest(item.place.state) && !setAside(item) && !waitsForDeploy(item.place.state);
}

// Whether the handles are taken away. Dragging saves the whole queue in the order its rows stand
// in, so it is offered only where every row an order could move is on the screen. The waiting tab
// hides only rows no order moves — the ones a job goes on for, which the pin holds at the front,
// and one that is only reporting — so it drags like the whole list; any other tab, a condition or
// a search hides waiting rows in between, and a saved order would move rows nobody could see.
export function dragBlocked(view: TodoView, searching: boolean = false): boolean {
  return (view.filter !== "all" && view.filter !== "waiting") || conditionCount(view.conditions) > 0 || searching;
}

// The whole queue section as the order is saved from, whatever tab is showing: the rows a tab hides
// are still part of the order the bot is asked to write.
export function queueSection(board: TodoBoard): TodoItem[] {
  return queueWith(board.queue, reportingOf(board));
}

// The queue's ids in the order a drop leaves them in: dragging a row up puts it ahead of the row
// it was dropped on, dragging it down puts it behind that row, and dropping it on itself moves
// nothing. The pin is applied last, so a row aimed at the pinned one, or anywhere above it,
// lands directly under it — the topmost place a waiting row can hold — and the order that goes
// to the bot is the order the section will stand the rows up in.
export function reorderedQueue(rows: TodoItem[], draggedId: number, overId: number): number[] {
  const from = rows.findIndex((row) => row.id === draggedId);
  const to = rows.findIndex((row) => row.id === overId);

  if (from === -1 || to === -1 || from === to) {
    return queueOrder(rows);
  }

  const dragged = rows.filter((row) => row.id === draggedId);
  const rest = rows.filter((row) => row.id !== draggedId);
  const at = rest.findIndex((row) => row.id === overId);

  return queueOrder(
    from < to
      ? [...rest.slice(0, at + 1), ...dragged, ...rest.slice(at + 1)]
      : [...rest.slice(0, at), ...dragged, ...rest.slice(at)]
  );
}

// The ids the bot is asked to write, read off rows standing in some order of their own: the pin
// first, and what is only reporting left out — that row stands in the section but is finished,
// so it is no part of the bot's open queue.
export function queueOrder(rows: TodoItem[]): number[] {
  return openOf(pinned(rows));
}

// The board as it stands once that order is written: the queue numbered from the front, which
// is what the bot writes over it. Nothing outside the open queue is touched, so a row that is
// only reporting keeps the number it had and the place that number gives it.
export function boardInOrder(board: TodoBoard, order: number[]): TodoBoard {
  const places = new Map(order.map((id, at) => [id, at + 1]));

  return {
    ...board,
    queue: board.queue
      .map((item) => {
        const position = places.get(item.id) ?? item.position;

        // A row whose place the order leaves as it was stays the item its row was drawn from.
        return position === item.position ? item : { ...item, position };
      })
      .sort(byQueueOrder)
  };
}

// The queue's own order, the one bmo-job answers a list in and the one the agency's free seats ask for work in:
// the lower priority first (a negative one included), then the lower position, then the lower number. The board is drawn in it so that
// what stands at the top of the screen is the item asked about first.
export function byQueueOrder(left: Pick<TodoItem, "priority" | "position" | "id">, right: Pick<TodoItem, "priority" | "position" | "id">): number {
  return left.priority - right.priority || left.position - right.position || left.id - right.id;
}

// The written form of each item already compared, so an item in hand is written once however many answers it is
// compared with. Items are never changed in place: a change is a new item.
const itemForms = new WeakMap<TodoItem, string>();

function itemForm(item: TodoItem): string {
  let form = itemForms.get(item);

  if (form === undefined) {
    form = JSON.stringify(item);
    itemForms.set(item, form);
  }

  return form;
}

// The board an answer brings, with every item that came back exactly as it was kept as the very item already in
// hand, so a row drawn from it is handed nothing new and is not drawn again (docs/web.md, the TODO panel's section).
// Items arrive as JSON, so their written forms are what is compared.
export function sameItemsKept(before: TodoBoard, answer: TodoBoard): TodoBoard {
  const known = new Map<number, TodoItem>();

  for (const item of [...before.queue, ...before.pending, ...before.held, ...before.merged, ...before.done]) {
    known.set(item.id, item);
  }

  const kept = (items: TodoItem[]): TodoItem[] =>
    items.map((item) => {
      const had = known.get(item.id);

      return had !== undefined && itemForm(had) === itemForm(item) ? had : item;
    });

  return {
    ...answer,
    queue: kept(answer.queue),
    pending: kept(answer.pending),
    held: kept(answer.held),
    merged: kept(answer.merged),
    done: kept(answer.done)
  };
}

// The board with the lines a word named read again put in where they stand, each that came back as it was kept as the
// very item in hand, and the queue's counts moved by what the lines now say (docs/web.md, the TODO panel's section).
// Null where a line is not on the board in hand or now stands in another list: the lines the board holds changed, and
// only the whole board says how.
export function patchedBoard(board: TodoBoard, rows: readonly TodoBoardRow[]): TodoBoard | null {
  const lists = { queue: board.queue, pending: board.pending, held: board.held, merged: board.merged, dropped: board.dropped, done: board.done };
  let { running, deploy, deploying } = board.standing;

  for (const row of rows) {
    const list = lists[row.list];
    const at = list.findIndex((item) => item.id === row.item.id);

    if (at === -1) return null;

    const before = list[at]!;
    const after = itemForm(before) === itemForm(row.item) ? before : row.item;

    if (after === before) continue;

    // A line's place in its list follows its priority, which the whole board says.
    if (after.priority !== before.priority) return null;

    if (row.list === "queue") {
      const was = before.place.state;
      const now = after.place.state;

      running += Number(jobRunsNow(now)) - Number(jobRunsNow(was));
      deploy += Number(waitsForDeploy(now)) - Number(waitsForDeploy(was));
      deploying += Number(now === "deploying") - Number(was === "deploying");
    }

    lists[row.list] = list.map((item, index) => (index === at ? after : item));
  }

  const moved = (Object.keys(lists) as (keyof typeof lists)[]).some((name) => lists[name] !== board[name]);

  return moved ? { ...board, ...lists, standing: { ...board.standing, running, deploy, deploying } } : board;
}

// What the folded panel's strip says at a glance. It counts what the queue section is showing, so
// an item that is reporting is counted there as long as it stands there.
// It counts the whole queue, not what a search or a condition left on the screen: the strip says
// how the queue stands.
export function todoSummary(t: Translate, board: TodoBoard): string {
  const waiting = board.standing.pending;
  const queue = board.standing.queue - board.standing.deploying + reportingOf(board).length;
  // What is set aside is counted in the header even though its rows are not shown. Out of the
  // way is the point of it; forgotten is not, and a number he can see is what keeps the two
  // apart.
  const parts = [t("todo.label.summary_queue", { n: queue })];

  if (board.standing.deploying > 0) {
    parts.push(t("todo.label.summary_deploying", { n: board.standing.deploying }));
  }

  if (waiting > 0) {
    parts.push(t("todo.label.summary_pending", { n: waiting }));
  }

  if (board.standing.held > 0) {
    parts.push(t("todo.label.summary_held", { n: board.standing.held }));
  }

  if (board.standing.merged > 0) {
    parts.push(t("todo.label.summary_merged", { n: board.standing.merged }));
  }

  return parts.join(" · ");
}

// The count a state tab carries as its badge, out of the whole table rather than what a search or
// a condition left on the screen, or null for a tab that carries none: all is the sum of the
// rest and done only ever grows. The queue splits between waiting and running, and a row that is
// reporting is counted under running as the tab shows it.
export function filterCount(board: TodoBoard, filter: TodoFilter): number | null {
  const standing = board.standing;

  switch (filter) {
    case "waiting":
      return standing.queue - standing.running - standing.deploying;
    case "running":
      return standing.running + reportingOf(board).length;
    case "deploying":
      return standing.deploying;
    case "pending":
      return standing.pending;
    case "held":
      return standing.held;
    case "merged":
      return standing.merged;
    default:
      return null;
  }
}

// The panel is dragged by its edge, and a width outside these bounds is not one it takes.
export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return PANEL_DEFAULT_WIDTH;
  }

  return Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, Math.round(width)));
}

// Which row a press's name belongs to. The name is this module's own, so it is read back here.
function rowOf(key: string): number {
  return Number(key.slice(0, key.indexOf(":")));
}

// The ids of the rows the bot's own queue holds: what is finished stands in the section while
// its report goes out, but the queue itself is the unfinished ones.
function openOf(rows: TodoItem[]): number[] {
  return rows.filter((row) => !row.done).map((row) => row.id);
}

// The finished items whose run is still writing its report.
function reportingOf(board: TodoBoard): TodoItem[] {
  return board.done.filter((item) => item.place.state === "reporting");
}

// The queue with the reporting items standing back in it, each where its own priority puts it,
// and the pin over the whole of it. The archive's own order is priority then id, and the sort is
// stable, so every row that was already in the queue stays exactly where the archive handed it
// over, only under whatever the pin lifts.
function queueWith(queue: TodoItem[], reporting: TodoItem[]): TodoItem[] {
  if (reporting.length === 0) {
    return pinned(queue);
  }

  return pinned([...queue, ...reporting].sort(byQueueOrder));
}

// The one pin, and the section and a drop's saved order both come through it, so the list shown
// and the list saved cannot be two lists: a row whose job is at work this moment stands at the
// head, then a row whose job goes on but waits — on the work it left running, a seat, a checkout —
// or stands under examination or winds down, and everything under them keeps the order it came in
// with — the owner's numbering where the section stands the rows up, the drop's own arrangement
// where a row has just been let go of. Each of the two pinned groups keeps that order too. A row
// wearing reporting is lifted with them: its job has not ended, and a row that dropped back to its
// number the moment the job marked it done would jump down the list while the job still runs.
//
// The pin is in the order itself rather than laid over the display, because what a drop saves is
// the rows as they stand on the screen. A pin the saved order could not say would put a row at a
// place that means nothing in stored terms, and then the screen would no longer be what gets
// saved — which is the very thing the hidden handles under a filter are for.
function pinned(rows: TodoItem[]): TodoItem[] {
  const going = (row: TodoItem): boolean => jobGoingOn(row.place.state);
  const running = rows.filter(going);

  if (running.length === 0) {
    return rows;
  }

  const atWork = (row: TodoItem): boolean => jobAtWork(row.place);

  return [...running.filter(atWork), ...running.filter((row) => !atWork(row)), ...rows.filter((row) => !going(row))];
}

// Which sections a filter leaves standing: the state a section holds is the state it is named
// for, and the queue holds both of the unfinished ones.
function holdsFilter(key: TodoSection["key"], filter: TodoFilter, searching: boolean): boolean {
  // What is set aside stands under the queue on the overall tab, where the reason an item is not
  // starting is read beside it, and under its own chip. It stays out of the way of every other
  // view, which is the whole of what setting one aside is for: he asked not to see them. A search
  // reaches it too, so nothing is ever lost by holding it.
  if (key === "held") {
    return filter === "held" || filter === "all" || searching;
  }

  // What is merged is out of the way the same way: its work is carried by another row.
  if (key === "merged") {
    return filter === "merged" || searching;
  }

  // What was dropped is out of the way the same way: it was finished without being done.
  if (key === "dropped") {
    return filter === "dropped" || searching;
  }

  if (filter === "all") {
    return true;
  }

  if (key === "queue") {
    return filter === "waiting" || filter === "running" || filter === "deploying";
  }

  return key === filter;
}

// Whether a filter shows a row standing at `code`. Every code whose job is still going on stands under the running
// chip, whatever word that row wears, and the queue's own rest holds the rows no job is working — including the wait
// for a model before a send goes out, the holds and the deployment waits that start by themselves, and the row the
// console could not read at all. The queue's rest is the queue's own: a hold in the held list is the owner's, which
// only starts when he says so.
function shownBy(code: ItemPlaceState, filter: TodoFilter, key: TodoSection["key"]): boolean {
  if (filter === "all") return true;
  if (filter === "running") return jobGoingOn(code);
  if (filter === "waiting") return key === "queue" && inQueueRest(code);

  return code === FILTER_PLACES[filter];
}

// How far back the finished list currently reaches, and how far the next read should. The panel
// asks for the whole run it has scrolled through rather than for the next page alone: one answer
// from the archive is always consistent with itself, where a stack of pages can skip a row or
// show one twice when something is marked done between two of them.
export function nextDoneLimit(shown: number, total: number): number | null {
  return shown >= total ? null : Math.min(total, Math.max(shown, 0) + DONE_PAGE_SIZE);
}

// What a re-read asks for when news arrives rather than when he scrolls. It is what he already
// has, rounded up to a whole page, so a refresh never takes back the rows he scrolled down to.
export function keptDoneLimit(shown: number): number {
  return Math.max(DONE_PAGE_SIZE, Math.ceil(shown / DONE_PAGE_SIZE) * DONE_PAGE_SIZE);
}

// The line under the finished list. It says where the list ends and why: everything there is,
// everything that matched, or nothing that matched at all. A list still being scrolled says
// nothing, because the next page is on its way.
export function doneTail(t: Translate, input: { shown: number; total: number; searching: boolean }): string | null {
  if (input.shown < input.total) {
    return null;
  }

  // A list with nothing in it already says so in the section's own empty line.
  if (input.total === 0) {
    return null;
  }

  return input.searching
    ? t("todo.message.done_all_found", { n: input.total })
    : t("todo.message.done_all_loaded", { n: input.total });
}

// What the whole search found, counted across the three lists, for the line above them. A search
// that found nothing anywhere says so once rather than three times over.
// Every text one row carries for the search: what the row shows, in the words it shows them, and
// what the item holds that the row does not. The server filters with this and the panel marks the
// hits with it, so the two can never disagree about why a row was found.
function modelSearchText(item: TodoItem): string | null {
  const short = itemModel(item);
  const whole = itemModel(item, true);

  return short === null ? null : short === whole ? short : `${short} ${whole}`;
}

export function todoSearchFields(
  t: Translate,
  item: TodoItem,
  rooms: RoomSummary[],
  now: number = toUnixSeconds(Date.now())
): SearchField[] {
  const pending = item.place.state === "awaiting-approval";

  return [
    { label: t("todo.label.field_id"), text: `#${item.id}`, shown: true },
    { label: t("todo.label.field_title"), text: item.title, shown: true },
    { label: t("todo.label.field_state"), text: stateLabel(t, item), shown: true },
    // The model the row's chip shows short, found by its whole name as well, which its tooltip shows.
    { label: t("todo.label.field_model"), text: modelSearchText(item), shown: true },
    { label: t("todo.label.field_worker"), text: item.worker, shown: true },
    { label: t("todo.label.field_unfinished"), text: unfinishedLabel(t, item), shown: true },
    { label: t("todo.label.field_requester"), text: pending ? requesterLine(item, rooms) : item.requester, shown: pending },
    { label: t("todo.label.field_stopped"), text: stoppedLine(t, item), shown: true },
    // A held row's reason and the reason its job notices are off, each under the row's title.
    { label: t("todo.label.hold_reason"), text: item.heldAt === null ? null : item.heldReason, shown: true },
    { label: t("todo.label.drop_reason"), text: item.dropReason, shown: true },
    { label: t("todo.label.notices_reason"), text: item.noticesOff?.reason ?? null, shown: true },
    { label: t("todo.label.field_waiting"), text: waitingLine(t, item, now), shown: true },
    // What the job under way waits for, which the row says on a line of its own.
    { label: t("todo.label.field_job_wait"), text: jobWaitLine(t, item, now), shown: true },
    { label: t("todo.label.field_job_stuck"), text: jobStuckLine(t, item, now), shown: true },
    // What the item waits for, read part by part in the item's window, and the note whoever set it waiting left,
    // which the row also says on its face. A row found by one of these says so under itself, the way a row found
    // in its instruction or its report does.
    { label: t("todo.label.wait_condition"), text: waitConditionText(t, item), shown: false },
    { label: t("todo.label.wait_note"), text: item.place?.wait?.reason ?? null, shown: false },
    { label: t("todo.label.field_deploy_waits"), text: deployWaitsLine(t, item), shown: true },
    { label: t("todo.label.field_merged"), text: item.mergedInto === null ? null : t("todo.label.field_merged_into", { id: item.mergedInto }), shown: true },
    {
      label: t("todo.label.field_checkout"),
      text: item.holding === null ? null : t("todo.label.field_checkout_reason", { reason: item.holding }),
      shown: true
    },
    { label: t("todo.label.field_instruction"), text: item.instruction, shown: false },
    { label: t("todo.label.field_report"), text: item.reports.length === 0 ? null : item.reports.map((report) => report.body).join("\n\n"), shown: false },
    { label: t("todo.label.field_unfinished"), text: item.unfinished, shown: false },
    { label: t("todo.label.field_note"), text: item.note, shown: false }
  ];
}

export function searchTally(board: TodoBoard): number {
  return board.queue.length + board.pending.length + board.held.length + board.merged.length + board.droppedTotal + board.doneTotal;
}
