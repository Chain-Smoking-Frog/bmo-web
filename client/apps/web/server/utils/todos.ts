import { DONE_MAX, DONE_PAGE_SIZE, TODO_REPORTS_FRESH_MS, TODO_SEARCH_LIMIT, UNFINISHED_PAIR_MS, WORKER_AGENT } from "#shared/config";
import { heldForDeploy, jobRunsNow, waitsForDeploy } from "#shared/item-place";
import { waitedItems } from "#shared/queue-standing";
import { filterRecords } from "bmo-ui/shared/search";
import { FROM_TODO_LABEL, noteStrands, sourcesOf } from "#shared/raised-from";
import { wording } from "#shared/wording";
import { byQueueOrder, NO_CONDITIONS, NO_ROOM, todoSearchFields, unfinishedState } from "../../app/domain/todos";
import { agency, agencyCall, agencyRoute, isJobUnderWay } from "./agency";
import { job, jobCall, ownersWaitingQuestions } from "./job";
import { reviewOf, seatOf } from "./job-stages";
import { namedLabel } from "./todo-assignment";
import { heldKindOf, heldWaitsItself } from "./todo-hold";
import { ACCOUNT_LABEL, itemOfAccount } from "./todo-reach";

import type { components, Note, Item, Report, Queue } from "bmo-job-client";
import type { DeployHold, ItemPlace, ItemWait, StandingNote, TodoBoard, TodoBoardRow, TodoChoices, TodoItem, TodoNote, TodoReport, TodoReview, TodoStanding, WaitedItem, JobStageSeat } from "#shared/types";
import type { TodoConditions } from "../../app/domain/todos";

type Hold = components["schemas"]["Hold"];

// The TODO as bmo-job reads it in its fixed API (bmo-job's `docs/api.md`): the items it keeps, the queues they
// wait in, and each item's notes and reports, read into the rows the panel shows. The item carries its own title,
// brief, priority, state, assignee and approvals; what its job ran, what it spent and the long wait it marked are
// no part of an item and stand empty (docs/boundary.md, 「Gaps the console meets」).

// What a caller asked to find, or null for the ordinary list. Whitespace alone is not a search: it would match
// every row and read as the list having been filtered to itself.
export function searchedFor(value: unknown): string | null {
  const query = typeof value === "string" ? value.trim().slice(0, TODO_SEARCH_LIMIT) : "";

  return query === "" ? null : query;
}

// How many finished items to read. The panel asks for the whole run it has scrolled through rather than for the
// next page alone.
export function doneLimit(value: unknown): number {
  const asked = Number.parseInt(typeof value === "string" ? value : "", 10);

  return Number.isInteger(asked) && asked > 0 ? Math.min(asked, DONE_MAX) : DONE_PAGE_SIZE;
}

// The numbers asked for, as `?ids=1,2,3`; anything that is not a whole number is passed over.
export function idsOf(value: unknown, limit: number): number[] {
  const raw = typeof value === "string" ? value.split(",") : [];

  return raw.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, limit);
}

// An item filed under a project's scope is worked in that project's own queue and stands on no list of the board.
const onBoard = (item: Item): boolean => !item.scope?.startsWith("project:");

const seconds = (ms: number | null | undefined): number | null => (ms === null || ms === undefined ? null : Math.floor(ms / 1000));

/** Every item, a page at a time, in the queue's order, narrowed as bmo-job's `GET /items` narrows them. */
export async function allItems(query: { q?: string; state?: string; label?: string } = {}): Promise<Item[]> {
  const found: Item[] = [];
  let after: number | undefined;

  for (;;) {
    const page = await jobCall(
      job().GET("/items", {
        params: { query: { limit: 500, ...(after === undefined ? {} : { after }), ...(query.q === undefined ? {} : { q: query.q }), ...(query.state === undefined ? {} : { state: query.state }), ...(query.label === undefined ? {} : { label: query.label }) } }
      })
    );

    found.push(...page.items);

    if (!page.more || page.items.length === 0) return found;

    after = page.items[page.items.length - 1]!.id;
  }
}

/** Every queue and how it stands, which is where the panel reads its pause and the deployment's hold. */
export async function readQueues(): Promise<Queue[]> {
  const found: Queue[] = [];
  let after: string | undefined;

  for (;;) {
    const page = await jobCall(
      job().GET("/queues", { params: { query: { limit: 500, ...(after === undefined ? {} : { after }) } } })
    );

    found.push(...page.items);

    if (!page.more || page.items.length === 0) return found;

    after = page.items[page.items.length - 1]!.name;
  }
}

// The deployment's hold among queues read in name order: the first hold there is, with the queue carrying it. The
// queues arrive ordered by name, so the first is the same one every reading of the hold comes back to.
function firstDeployHold(queues: readonly Queue[]): { queueName: string; hold: Hold } | null {
  for (const queue of queues) {
    const hold = queue.holds[0];

    if (hold !== undefined) return { queueName: queue.name, hold };
  }

  return null;
}

/**
 * The deployment's hold and where it stands, read from the queues: the first hold among them — the one the title
 * bar's mark shows and the release lets go. The queue's name and the hold's key travel with it, so the release names
 * the one hold it means and leaves every other hold standing. Null where no queue is held.
 */
export async function readDeployHold(): Promise<{ queueName: string; hold: Hold } | null> {
  return firstDeployHold(await readQueues());
}

// A deployment's hold as the queue keeps it: a hold whose reason says what it waits for. A hold that does not
// read as one is still a hold.
export function holdOf(value: unknown): DeployHold | null {
  if (value === null || value === undefined) return null;

  const hold = (typeof value === "object" ? value : {}) as { since?: number; until?: number | null; reason?: string; actorName?: string };

  return {
    since: typeof hold.since === "number" ? Math.floor(hold.since / 1000) : 0,
    until: typeof hold.until === "number" ? Math.floor(hold.until / 1000) : 0,
    commits: [],
    breaks: null,
    waitingOn: typeof hold.reason === "string" && hold.reason !== "" ? [hold.reason] : null,
    waitingFor: null,
    passing: []
  };
}

/** A row as the list carries it: the fields the list draws, with the item's long texts and its reports' bodies
 * left to the item's own read when its window opens (docs/web.md, the TODO panel's section). */
export function listItem(row: TodoItem): TodoItem {
  return {
    ...row,
    instruction: "",
    goal: null,
    background: null,
    conversation: [],
    reports: row.reports.map((report) => ({ ...report, body: "" }))
  };
}

/** An item's reports as the dialog reads them: the closing ones first, the latest leading, then the rest in the
 * order they were written, which is the order bmo-job hands them in. The report its unfinished note is read from
 * stands as that note alone. */
export function reportRows(reports: readonly Report[]): TodoReport[] {
  const note = noteReport(reports);
  const rows = reports.filter((report) => report !== note).map((report) => ({ id: report.id, kind: report.kind, body: report.body, actor: report.actorName, at: Math.floor(report.createdAt / 1000) }));

  return [...rows.filter((row) => row.kind === "final").reverse(), ...rows.filter((row) => row.kind !== "final")];
}

// The labels an item keeps its unfinished note's resolution in, and the one an item carried over from the old board
// keeps the note itself in (docs/web.md, the TODO panel's section).
const UNFINISHED_LABEL = "unfinished";
const RESOLVED_AT_LABEL = "unfinished_resolved_at";
const RESOLUTION_LABEL = "unfinished_resolution";

// The label bmo-job's `job account` gives the held report it keeps an unfinished note in (its docs/api.md, 「Reports」);
// a hold's reason and a run's stop-here account are held reports with no label.
const NOTE_LABEL = { key: "account", value: "unfinished" } as const;

// Whether an unlabelled held report is a note written before bmo-job labelled it: the very next report is a final one
// by the same writer, written close enough behind it to be the account `job account` wrote with the note, where a
// hold's reason and a run's stop-here account stand with no final report written with them.
function pairedNote(report: Report, next: Report | undefined): boolean {
  return next?.kind === "final" && next.actorName === report.actorName && next.createdAt - report.createdAt <= UNFINISHED_PAIR_MS;
}

// The report an item's unfinished note is read from: the latest held report labelled the note, or unlabelled and
// paired with the account written with it. Null where none is.
function noteReport(reports: readonly Report[]): Report | null {
  for (let at = reports.length - 1; at >= 0; at -= 1) {
    const report = reports[at]!;
    const labelled = report.labels[NOTE_LABEL.key] === NOTE_LABEL.value;
    const unlabelled = Object.keys(report.labels).length === 0;

    if (report.kind === "held" && (labelled || (unlabelled && pairedNote(report, reports[at + 1])))) return report;
  }

  return null;
}

type Unfinished = Pick<TodoItem, "unfinished" | "unfinishedResolvedAt" | "unfinishedResolution">;

const NO_UNFINISHED: Unfinished = { unfinished: null, unfinishedResolvedAt: null, unfinishedResolution: null };

/** An item's unfinished note: its words, from its reports, else from the label an item carried over from the old board
 * keeps them in, and the moment and the name its report was written under, both null for such a label. Null where the
 * item left none. */
export function unfinishedNoteOf(item: Pick<Item, "labels">, reports: readonly Report[]): {
  text: string;
  writtenAt: number | null;
  writtenBy: string | null;
} | null {
  const report = noteReport(reports);
  const text = report?.body ?? (item.labels[UNFINISHED_LABEL]?.trim() || null);

  return text === null ? null : { text, writtenAt: report?.createdAt ?? null, writtenBy: report?.actorName ?? null };
}

/** An item's unfinished note and its resolution: the note as `unfinishedNoteOf` reads it, and the resolution its labels
 * keep, unless the note, or a line raised from it and not dropped, came after it (docs/web.md, the TODO panel's
 * section, where an unfinished note is read from). */
export function unfinishedOf(item: Pick<Item, "labels">, reports: readonly Report[], raised: readonly Item[] = []): Unfinished {
  const note = unfinishedNoteOf(item, reports);

  if (note === null) return NO_UNFINISHED;

  const resolvedAt = resolvedAtOf(item.labels);
  const after = (ms: number) => resolvedAt === null || Math.floor(ms / 1000) > resolvedAt;
  const holds = resolvedAt !== null && (note.writtenAt === null || !after(note.writtenAt)) &&
    !raised.some((line) => line.state !== "dropped" && after(line.createdAt));

  return { unfinished: note.text, unfinishedResolvedAt: holds ? resolvedAt : null, unfinishedResolution: holds ? (item.labels[RESOLUTION_LABEL] ?? "") : null };
}

/** The lines raised from notes, by the item of each note their `from-todo` label names. */
export type RaisedLines = ReadonlyMap<number, readonly Item[]>;

const NO_RAISED: RaisedLines = new Map();

/** The lines among some items raised from notes, by the note's item. */
export function raisedLinesAmong(items: readonly Item[]): RaisedLines {
  const found = new Map<number, Item[]>();

  for (const line of items) {
    for (const item of new Set(sourcesOf(line.labels[FROM_TODO_LABEL]).map((source) => source.item))) {
      found.set(item, [...(found.get(item) ?? []), line]);
    }
  }

  return found;
}

/** Every line raised from a note, by the note's item, read by bmo-job's label filter. */
export async function readRaisedLines(): Promise<RaisedLines> {
  return raisedLinesAmong(await allItems({ label: FROM_TODO_LABEL }));
}

/** The moment an item's labels say its unfinished note was resolved, in epoch seconds, or null where they say none. */
export function resolvedAtOf(labels: Record<string, string>): number | null {
  const at = Number(labels[RESOLVED_AT_LABEL]);

  return Number.isInteger(at) && at > 0 ? at : null;
}

/** An item's labels with its unfinished note resolved at a moment, in epoch milliseconds, by the line saying why; every
 * other label kept as it stands. */
export function labelsResolving(labels: Record<string, string>, why: string, at: number): Record<string, string> {
  return { ...labels, [RESOLVED_AT_LABEL]: String(Math.floor(at / 1000)), [RESOLUTION_LABEL]: why };
}

// The label an item held before bmo-job kept a hold's reason may carry: the moment the console set it aside, in epoch
// milliseconds.
const HELD_SINCE_LABEL = "held-since";

// The moment such a hold set the item aside, where its label says one.
function heldSince(labels: Record<string, string>): number | null {
  const since = Number(labels[HELD_SINCE_LABEL]);

  return Number.isFinite(since) && since > 0 ? since : null;
}

// Why and since when a held item was set aside: the hold bmo-job keeps on it, else, for an item held before bmo-job kept
// one, its latest held report no older than the moment its label names. An item with neither says when, where its
// label says it, and nothing of why (docs/web.md, the TODO panel's section).
function heldOf(item: Item, reports: readonly Report[]): { heldReason: string | null; heldAt: number | null } {
  if (item.hold !== null) return { heldReason: item.hold.reason, heldAt: Math.floor(item.hold.at / 1000) };

  const since = heldSince(item.labels);
  const held = reports.filter((report) => report.kind === "held" && (since === null || report.createdAt >= since)).at(-1);
  const at = held?.createdAt ?? since;

  return { heldReason: held?.body ?? null, heldAt: at === null ? null : Math.floor(at / 1000) };
}

// Whether an approver approved the item: its approvals hold one of the `approval` kind; the chat agent's
// recommendation moves nothing (bmo-job's `docs/api.md`, 「Items」). What says whether it still waits on approval is its
// state alone.
export function approvedItem(item: Pick<Item, "approvals">): boolean {
  return item.approvals.some((approval) => approval.kind === "approval");
}

// Where an item stands, as the agency answers it (its `docs/api.md`, 「item states」): the one reading the panel
// takes an item's place from, so the list, the item's page and the job's page cannot say different things about it.
// The most items one call answers, which is as many as a page of the panel holds.
const PLACES_AT_ONCE = 500;

// The items read, by their number.
export type Places = ReadonlyMap<number, ItemPlace>;

// The agency's answer for items named.
type PlacesAnswer = { readAt?: number; items?: ItemPlace[] };

/** Where each of `ids` stands, read from the agency in pages of the most one call answers, every page of one reading
 * asked at once rather than one after another. A page that reaches no agency, or answers no item of it, is kept as
 * nothing was read of it: `placeOfItem` then wears the agency's own code for having read nothing, and the list is
 * drawn all the same (docs/web.md, the TODO panel's section). */
export async function readPlaces(ids: readonly number[]): Promise<Places> {
  const asked = [...new Set(ids)];
  const pages: number[][] = [];

  for (let first = 0; first < asked.length; first += PLACES_AT_ONCE) pages.push(asked.slice(first, first + PLACES_AT_ONCE));

  const found = new Map<number, ItemPlace>();

  for (const rows of await Promise.all(pages.map(readPlacePage))) {
    for (const row of rows) found.set(row.item, row);
  }

  return found;
}

// One page of the agency's answer, or nothing where it reached no agency or answered no row: an item nothing
// answered for says so on its own row.
async function readPlacePage(page: readonly number[]): Promise<ItemPlace[]> {
  try {
    const answer = await agencyRoute<PlacesAnswer>("GET", `/item-states?itemIds=${page.join(",")}`);

    return answer.items ?? [];
  } catch {
    return [];
  }
}

// The keys of a wait an agency predating their telling answers none for: a review wait's facts and why a wait stands.
const LATER_WAIT_KEYS = { check: null, orderer: null, owes: null, reason: null, said: null };

// Where one item stands, as the agency answered it, or its `unread` row where it answered none. An answer that names
// no wait at all, because none was read or the agency predates the telling, is handed on as one waiting on nothing,
// which is the shape every screen of the console reads; the same holds of the waiting reason, the stalled and looping
// marks and a wait's later keys, which an agency predating their telling answers no key for.
function placeOfItem(places: Places, item: number): ItemPlace {
  const place = places.get(item);

  if (place !== undefined) {
    return {
      ...place,
      jobWaiting: place.jobWaiting === null || place.jobWaiting === undefined ? null : { ...LATER_WAIT_KEYS, ...place.jobWaiting },
      jobStalled: place.jobStalled ?? null,
      jobLooping: place.jobLooping ?? null,
      waitReason: place.waitReason ?? null
    };
  }

  return {
    item,
    state: "unread",
    job: null,
    stage: null,
    stages: null,
    liveStage: null,
    reviewWaits: null,
    repository: null,
    commit: null,
    waitingCommits: [],
    wait: null,
    waitReason: null,
    jobWaiting: null,
    jobStalled: null,
    jobLooping: null,
    heldBy: null,
    at: null
  };
}

// The items a merged one is read against, by number: the item carrying it and the ones merged into it.
export type Items = ReadonlyMap<number, Item>;

const NO_ITEMS: Items = new Map();

const byNumber = (items: readonly Item[]): Items => new Map(items.map((item) => [item.id, item]));

// The merged items by the item carrying them, each group in number order: read once from `Items`, so a row's
// `mergedFrom` costs its own children rather than every item read.
export type MergedChildren = ReadonlyMap<number, readonly Item[]>;

const NO_MERGED_CHILDREN: MergedChildren = new Map();

/** The merged items among `items`, by the item carrying them, each group in number order. */
export function mergedChildrenOf(items: Items): MergedChildren {
  const found = new Map<number, Item[]>();

  for (const one of items.values()) {
    const into = one.mergedInto;

    if (into === null) continue;

    const siblings = found.get(into);

    if (siblings === undefined) found.set(into, [one]);
    else siblings.push(one);
  }

  for (const siblings of found.values()) siblings.sort((one, other) => one.id - other.id);

  return found;
}

const isMerged = (item: Item): boolean => item.state === "merged" || item.mergedInto !== null;

// The item carrying a merged one: the first along its merges that is not merged itself. Null where a merge names an
// item not among those read, or the merges turn back on themselves.
export function carrierOf(item: Item, items: Items): Item | null {
  const seen = new Set<number>([item.id]);
  let at = item;

  while (isMerged(at)) {
    const next = at.mergedInto === null ? undefined : items.get(at.mergedInto);

    if (next === undefined || seen.has(next.id)) return null;

    seen.add(next.id);
    at = next;
  }

  return at;
}

// Whether a merged item still waits on the item carrying it: that item stands unfinished. One whose carrier is
// finished, or cannot be read, is finished with it (docs/web.md, the TODO panel's section).
function waitsOnCarrier(item: Item, items: Items): boolean {
  if (!isMerged(item)) return false;

  const carrier = carrierOf(item, items);

  return carrier !== null && carrier.state !== "done" && carrier.state !== "dropped";
}

export const isFinished = (item: Item, items: Items): boolean =>
  item.state === "done" || item.state === "dropped" || (isMerged(item) && !waitsOnCarrier(item, items));

type List = "queue" | "pending" | "held" | "merged" | "dropped" | "done";

/** Where an item stands among the board's lists as bmo-job's own state settles it, before the agency is asked
 * anything: every list but the one a hold shares with the queue. Reading the finished lists this way lets a board cut
 * its page before it asks where anything stands, since only a hold turns on the agency's answer. */
function listOfState(item: Item, items: Items): List | null {
  // Dropped work is finished but was never done, so it stands apart from what was (docs/web.md, the TODO panel's
  // section).
  if (item.state === "dropped") return "dropped";
  if (isFinished(item, items)) return "done";
  if (isMerged(item)) return "merged";

  return null;
}

// Whether each held item was stopped by the owner, by `heldStops`: a hold taken for the owner's stop is the owner's
// whoever wrote the label, so the lists are cut with the stops read first.
type Stops = ReadonlyMap<number, boolean>;

function listOf(item: Item, items: Items, places: Places, stops: Stops): List {
  const settled = listOfState(item, items);

  if (settled !== null) return settled;

  // Only the owner's own hold stands among the holds. A hold waiting for an item that has not ended, and one a
  // supervisor or the agency took, stand in the queue, as a hold the deployment keeps does (docs/web.md, the TODO
  // panel's section).
  if (
    item.state === "held" &&
    !heldForDeploy(item.state, placeOfItem(places, item.id).state) &&
    !heldWaitsItself(heldKindOf(item, stops.get(item.id) ?? false))
  ) return "held";
  // A draft waits on the owner wherever it was filed; every other state is past approval, an item opened by itself
  // under an unattended label among them (bmo-job's `docs/api.md`, 「Unattended labels」).
  if (item.state === "draft") return "pending";

  return "queue";
}

// Which places a job of the item is going on for, which wait on a deployment, and which hold is the deployment's
// rather than the item's, are read by the one shared table of the codes (`#shared/item-place`) — the same reading the
// queue's counts, the filters, a row's acts and every screen's word are made from, so nothing of an item's standing
// is worked out twice in this console.
function itemOf(
  item: Item,
  place: ItemPlace,
  reports: readonly Report[] = [],
  note: string | null = null,
  underWay: JobUnderWay | null = null,
  stopped = false,
  items: Items = NO_ITEMS,
  raised: RaisedLines = NO_RAISED,
  children: MergedChildren = NO_MERGED_CHILDREN
): TodoItem {
  const held = heldOf(item, reports);
  const finished = isFinished(item, items);

  return {
    id: item.id,
    title: item.title,
    instruction: item.brief,
    goal: item.goal,
    background: item.background,
    // The item's own words, each with who wrote it and when. The moment reads in seconds like every other
    // moment the console hands the browser.
    conversation: item.conversation.map((word) => ({ who: word.speakerName, at: Math.floor(word.at / 1000), text: word.text })),
    requester: item.requesterName ?? "",
    requesterId: null,
    chatId: null,
    approved: approvedItem(item),
    awaitingApproval: item.state === "draft",
    recommended: item.approvals.some((approval) => approval.kind === "recommendation"),
    done: finished,
    priority: item.priority,
    position: item.position,
    status: item.state,
    model: namedLabel(item.labels, "model"),
    agent: namedLabel(item.labels, "agent"),
    role: namedLabel(item.labels, "role"),
    // The agent the job under way runs on, the agency's own word for it, never the item's label (docs/web.md, the TODO
    // panel's section): the label may name the next launch's agent, and the job keeps the one it was launched with.
    jobAgent: underWay?.agent ?? null,
    jobStageSeats: underWay !== null && underWay.job === place.job ? underWay.stageSeats : [],
    ranOn: null,
    worker: item.assigneeName,
    attempts: 1,
    stopped: null,
    holding: null,
    waiting: null,
    deployWaits: false,
    // Where the item stands, as the agency answered it: the one thing every screen reads a row's word, its tab and
    // its acts off, whether the place is a job's, a close's, a hold winding down or a deployment carrying the change
    // (docs/web.md, the TODO panel's section).
    place,
    orderActive: false,
    seconds: null,
    spans: [],
    note,
    reports: reportRows(reports),
    rejections: item.rejections,
    // Only finished work leaves a note behind (docs/web.md, the TODO panel's section).
    ...(finished ? unfinishedOf(item, reports, raised.get(item.id)) : NO_UNFINISHED),
    // A hold's time and reason, read only while the item is held, so a released item says nothing of an earlier hold.
    // Why it was dropped, read only for the rows of the dropped list (`readTodoBoard`).
    dropReason: null,
    heldAt: item.state === "held" ? held.heldAt : null,
    heldReason: item.state === "held" ? held.heldReason : null,
    // Held by the owner's stop or a plain hold of the owner's, or waiting for an item or for a check: bmo-job keeps no
    // wind-down of its own, so none reads as one (docs/web.md, the TODO panel's section).
    heldKind: item.state === "held" && !heldForDeploy(item.state, place.state) ? heldKindOf(item, stopped) : null,
    noticesOff: item.noticesOff === null ? null : { reason: item.noticesOff.reason, at: Math.floor(item.noticesOff.at / 1000) },
    mergedInto: item.mergedInto,
    // bmo-job ends an item as it merges it, so the moment it ended is the moment of its merge.
    mergedAt: isMerged(item) ? seconds(item.endedAt) : null,
    mergedIntoTitle: item.mergedInto === null ? null : (items.get(item.mergedInto)?.title ?? null),
    mergedFrom: (children.get(item.id) ?? []).map((one) => ({ id: one.id, title: one.title, done: isFinished(one, items) })),
    createdAt: Math.floor(item.createdAt / 1000),
    doneAt: seconds(item.endedAt)
  };
}

// One of the agency's jobs as the row's reading takes it from its `running` filter: a job under way, the item it
// works on and the agent it runs on. Which of them the filter lists — a job under its orderer's review among them,
// since it still holds its agent's seat (agency's `docs/api.md`, 「assignments and jobs」, and `docs/job-review.md`)
// — is where a row has a job at all: an item with no such job has none, its lease notwithstanding, since a launch
// leases the item before the agency writes its job. Where a job of the item stands is the item's place, which the
// agency answers beside the row and nothing here works out again.
type UnderWayJob = { id: number; itemId: number; state: string; agentName?: string | null; review?: unknown };

// What a row reads of the job under way for its item: the job, the agent it runs on and its stages' seats. Where that
// job stands is never worked out here — the agency answers it as the item's place, beside the row.
type JobUnderWay = { job: number; agent: string | null; stageSeats: (JobStageSeat | null)[] };

function underWayOf(job: UnderWayJob): JobUnderWay {
  const agent = (job.agentName ?? "").trim();

  const seats = reviewOf(job).stageSeats;

  return { job: job.id, agent: agent === "" ? null : agent, stageSeats: Array.isArray(seats) ? seats.map(seatOf) : [] };
}

function standsUnderWay(job: UnderWayJob): boolean {
  return job.itemId > 0 && isJobUnderWay(job.state);
}

/** The job under way of every item one runs for, by its item; empty where the agency does not answer. */
export async function jobsUnderWay(): Promise<Map<number, JobUnderWay>> {
  try {
    const jobs = await agencyCall(agency().GET("/jobs", { params: { query: { running: true, limit: 500 } } }));

    return new Map(jobs.items.filter(standsUnderWay).map((job) => [job.itemId, underWayOf(job)]));
  } catch {
    // The item list reads either way; a job nothing answered for names no agent to the row.
    return new Map();
  }
}

/** The job under way for one item, with the agent it runs on, or null where none is. */
export async function jobUnderWayFor(id: number): Promise<JobUnderWay | null> {
  try {
    const jobs = await agencyCall(agency().GET("/jobs", { params: { query: { itemId: id, running: true, limit: 5 } } }));
    const job = jobs.items.find((one) => one.itemId === id && standsUnderWay(one));

    return job === undefined ? null : underWayOf(job);
  } catch {
    return null;
  }
}

/** One item by its number, or null where there is no such item. Its wait's own items are read beside it, so the
 * window says what it waits for rather than only that it waits (docs/web.md, the TODO modal). */
export async function readTodoItem(id: number): Promise<TodoItem | null> {
  try {
    const [item, notes, reports, underWay, raised, places] = await Promise.all([
      jobCall(job().GET("/items/{itemId}", { params: { path: { itemId: id } } })),
      notesOf(id),
      reportsOfItem(id),
      jobUnderWayFor(id),
      readRaisedLines(),
      readPlaces([id])
    ]);

    keptReports.set(id, { changedAt: item.changedAt, readAt: Date.now(), reports });

    const merged = await mergesAmong([item]);
    const row = itemOf(
      item,
      placeOfItem(places, id),
      reports,
      notes.map((note) => note.text).at(-1) ?? null,
      underWay,
      notes.at(-1)?.labels.kind === "stop",
      merged,
      raised,
      mergedChildrenOf(merged)
    );

    return (await withWaitingOn([row]))[0] ?? null;
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;
    throw error;
  }
}

/** The rows' waits answered: every row that waits on another item carries that item's title and where it stands,
 * read once for the whole set of rows rather than once per row, so the badge's tooltip says the same words the
 * item's window says (docs/web.md, the TODO panel's section). A row waiting on nothing, or on no item, is handed
 * back as it stands, and so is every row where the read of them failed, which says nothing read rather than gone. */
async function withWaitingOn(rows: readonly TodoItem[]): Promise<TodoItem[]> {
  const named = [...new Set(rows.flatMap((row) => waitedItems(row.place?.wait)))];

  if (named.length === 0) return [...rows];

  const [titles, places] = await Promise.all([titlesOf(named), readPlaces(named)]);

  if (titles === null) return [...rows];

  return rows.map((row) => {
    const own = waitedItems(row.place?.wait);

    return own.length === 0 ? row : { ...row, waitingOn: own.map((one) => ({ item: one, title: titles.get(one) ?? null, state: placeOfItem(places, one).state })) };
  });
}

// The titles of these items, read at the job service in pages of the most one call answers, each page asked at
// once; none where a page failed, which is no answer about any of them rather than an answer that holds none. A
// whole answer is what lets a number missing from it be said as an item gone.
async function titlesOf(ids: readonly number[]): Promise<Map<number, string> | null> {
  const asked = [...new Set(ids)];
  const pages: number[][] = [];

  for (let first = 0; first < asked.length; first += PLACES_AT_ONCE) pages.push(asked.slice(first, first + PLACES_AT_ONCE));

  try {
    const read = await Promise.all(pages.map((page) => jobCall(job().GET("/items", { params: { query: { ids: page.join(","), limit: PLACES_AT_ONCE } } }))));

    return new Map(read.flatMap((answer) => answer.items).map((one) => [one.id, one.title]));
  } catch {
    return null;
  }
}

// The items several items' merges are read against: every merged item, among which those merged into one of them
// stand, read once for them all, and the items their own merges lead through to the ones carrying them. A merged list
// that cannot be read leaves the items read alone; a carrier that cannot be read ends that one merge there.
export async function mergesAmong(items: readonly Item[]): Promise<Items> {
  if (items.length === 0) return NO_ITEMS;

  let merged: Item[];

  try {
    merged = await allItems({ state: "merged" });
  } catch {
    return byNumber(items);
  }

  const found = new Map<number, Item>([...byNumber(merged), ...byNumber(items)]);

  for (const item of items) {
    const seen = new Set<number>([item.id]);
    let at: Item = item;

    try {
      while (at.mergedInto !== null && !seen.has(at.mergedInto)) {
        const next: Item = found.get(at.mergedInto) ?? (await jobCall(job().GET("/items/{itemId}", { params: { path: { itemId: at.mergedInto } } })));

        seen.add(next.id);
        found.set(next.id, next);
        at = next;
      }
    } catch {
      // The merges read so far stand.
    }
  }

  return found;
}

/** Several items by their numbers, in number order; a number with no item behind it is left out. */
export async function readTodoItems(ids: readonly number[]): Promise<TodoItem[]> {
  if (ids.length === 0) return [];

  const [page, underWay, places] = await Promise.all([
    jobCall(job().GET("/items", { params: { query: { ids: [...new Set(ids)].sort((one, other) => one - other).join(","), limit: 500 } } })),
    jobsUnderWay(),
    readPlaces(ids)
  ]);

  const all = await mergesAmong(page.items);
  const children = mergedChildrenOf(all);
  const stops = await heldStops(page.items, places);

  return withWaitingOn(page.items.map((item) => itemOf(item, placeOfItem(places, item.id), [], null, underWay.get(item.id) ?? null, stops.get(item.id) ?? false, all, NO_RAISED, children)));
}

async function notesOf(todoId: number): Promise<Note[]> {
  return (await jobCall(job().GET("/items/{itemId}/notes", { params: { path: { itemId: todoId }, query: { limit: 500 } } }))).items;
}

/** Every report bmo-job keeps of an item, oldest first, read afresh. */
export async function reportsOfItem(todoId: number): Promise<Report[]> {
  return (await jobCall(job().GET("/items/{itemId}/reports", { params: { path: { itemId: todoId } } }))).items;
}

// The job a review entry examines: the agency writes its entries' reference as `job:<jobId>` (the agency's
// `docs/job-review.md`); any other reference names no job.
function reviewedJob(ref: string | null): number | null {
  const named = /^job:(\d+)$/.exec(ref ?? "");

  return named === null ? null : Number(named[1]);
}

/** An item's review as the dialog reads it, every entry in the order it was written, afresh. */
export async function readTodoReviews(todoId: number): Promise<TodoReview[]> {
  const entries: TodoReview[] = [];
  let after: number | undefined;

  for (;;) {
    const page = await jobCall(
      job().GET("/items/{itemId}/reviews", { params: { path: { itemId: todoId }, query: { after, limit: 500 } } })
    );

    for (const entry of page.items) {
      entries.push({
        id: entry.id,
        kind: entry.kind,
        stage: entry.stage ?? null,
        round: entry.round,
        body: entry.body,
        actor: entry.actorName,
        check: entry.labels.check ?? null,
        job: reviewedJob(entry.ref),
        at: Math.floor(entry.createdAt / 1000),
      });
    }

    after = page.items.at(-1)?.id;

    if (!page.more || after === undefined) return entries;
  }
}

/** An item's reports as the dialog reads them, afresh. */
export async function readTodoReports(todoId: number): Promise<TodoReport[]> {
  return reportRows(await reportsOfItem(todoId));
}

// The reports the board read of each item, with the item's `changedAt` at the reading and when it was read. bmo-job's
// rows carry no count of their reports, so the board reads them item by item for their kinds, order and unfinished
// note, and leaves their bodies to the item's own read; a reading stands for a minute while the item is unchanged
// (docs/boundary.md, 「Gaps the console meets」).
// Why each dropped item was dropped: the last note written on it by the time it was dropped, the one a drop is made
// with. A drop is final, so what is read is kept for as long as the item stands unchanged.
const keptDropReasons = new Map<number, { changedAt: number | null; reason: string | null }>();

// How many items' reports and notes the board reads at once: enough to cut a page's wait without opening more than
// a dozen and a half calls on the job service at once.
const ITEM_READS_AT_ONCE = 16;

async function dropReasons(items: readonly Item[]): Promise<Map<number, string | null>> {
  const found = new Map<number, string | null>();
  const stale = items.filter((item) => {
    const kept = keptDropReasons.get(item.id);

    if (kept !== undefined && kept.changedAt === item.changedAt) {
      found.set(item.id, kept.reason);
      return false;
    }

    return true;
  });

  for (let at = 0; at < stale.length; at += ITEM_READS_AT_ONCE) {
    await Promise.all(
      stale.slice(at, at + ITEM_READS_AT_ONCE).map(async (item) => {
        try {
          const ended = item.endedAt ?? Number.POSITIVE_INFINITY;
          const notes = (await notesOf(item.id)).filter((note) => note.createdAt <= ended);
          const reason = notes.length === 0 ? null : notes[notes.length - 1]!.text;

          keptDropReasons.set(item.id, { changedAt: item.changedAt, reason });
          found.set(item.id, reason);
        } catch {
          found.set(item.id, null);
        }
      })
    );
  }

  return found;
}

const keptReports = new Map<number, { changedAt: number | null; readAt: number; reports: Report[] }>();

// The reports of the items the board hands over, by item: each read again only where the minute is up or the item
// changed since. An item whose reports could not be read stands with none, as the item it is.
async function boardReports(items: readonly Item[]): Promise<Map<number, Report[]>> {
  const now = Date.now();
  const found = new Map<number, Report[]>();
  const stale = items.filter((item) => {
    const kept = keptReports.get(item.id);

    if (kept !== undefined && kept.changedAt === item.changedAt && now - kept.readAt < TODO_REPORTS_FRESH_MS) {
      found.set(item.id, kept.reports);
      return false;
    }

    return true;
  });

  for (let at = 0; at < stale.length; at += ITEM_READS_AT_ONCE) {
    await Promise.all(
      stale.slice(at, at + ITEM_READS_AT_ONCE).map(async (item) => {
        try {
          const read = await reportsOfItem(item.id);

          keptReports.set(item.id, { changedAt: item.changedAt, readAt: Date.now(), reports: read });
          found.set(item.id, read);
        } catch {
          found.set(item.id, []);
        }
      })
    );
  }

  return found;
}

/** The words added to one item, oldest first, as its notes carry them. */
export async function readTodoNotes(todoId: number): Promise<TodoNote[]> {
  return (await notesOf(todoId)).map((note) => ({
    id: note.id,
    todoId,
    author: note.actorName,
    authorId: null,
    text: note.text,
    addedAt: Math.floor(note.createdAt / 1000),
    jobId: null,
    deliveredAt: null,
    carried: false,
    kind: null,
    removedAt: null,
    removedBy: null
  }));
}

// What a line's conditions are judged against beyond its own fields: the items waiting on the owner's answer, read
// where the question condition asks for them, and the items and the reports read of every finished one, where the
// unfinished condition asks for them, with the lines raised from notes, which open a resolved one again.
interface Readings {
  awaiting: ReadonlySet<number>;
  all: Items;
  reports: ReadonlyMap<number, Report[]>;
  raised: RaisedLines;
}

// Whether a line meets the conditions: its own fields, whether one of its questions waits on the owner's answer, and
// its unfinished note's state; an item not finished yet has left no note, so it meets neither choice of that. The room
// a line came from is not on the fixed item, and no condition reads it.
function meets(item: Item, conditions: TodoConditions, readings: Readings): boolean {
  const worker = item.assigneeName ?? WORKER_AGENT;

  if (conditions.worker !== null && worker !== conditions.worker) return false;
  if (conditions.requester !== null && (item.requesterName ?? "") !== conditions.requester) return false;
  if (conditions.question === "awaiting" && !readings.awaiting.has(item.id)) return false;

  if (conditions.unfinished !== null) {
    const note = unfinishedOf(item, readings.reports.get(item.id) ?? [], readings.raised.get(item.id));

    if (!isFinished(item, readings.all) || unfinishedState(note) !== conditions.unfinished) return false;
  }

  return true;
}

// The items one of whose questions waits on the owner's answer, read only where the question condition asks for them,
// from the same reading the row's chip stands on (docs/web.md, 「A job standing on a question says so where the owner
// looks」).
async function awaitingItems(conditions: TodoConditions): Promise<Set<number>> {
  if (conditions.question === null) return new Set();

  return new Set((await ownersWaitingQuestions()).flatMap((question) => (question.itemId === null ? [] : [question.itemId])));
}

// The list a line stands in as its place reads it: an item held while a run of it still goes is winding down, which
// is what the agency answers, and it stands in the queue under that word until the run has ended and joins the holds
// after (docs/web.md, the TODO panel's section). An item held by its own job only until its close's commits go live
// stands in the queue too, where `listOf` already left it.
function rowList(item: Item, items: Items, places: Places, stops: Stops): List {
  const list = listOf(item, items, places, stops);

  return list === "held" && placeOfItem(places, item.id).state === "stopping" ? "queue" : list;
}

// The queue's counts, read off the very codes the rows wear their words, their chips and their tab off: a line counts
// as running while a job of it works on it, neither waiting for its seat nor with its change on its way live, as waiting on a deployment while
// its place is one the deployment speaks of, and as being put live while a deployment under way carries its change
// (docs/web.md, the TODO panel's section).
function standingOf(items: readonly Item[], all: Items, places: Places, stops: Stops): TodoStanding {
  const inList = (item: Item, list: List) => rowList(item, all, places, stops) === list;
  const code = (item: Item) => placeOfItem(places, item.id).state;

  return {
    queue: items.filter((item) => inList(item, "queue")).length,
    running: items.filter((item) => inList(item, "queue") && jobRunsNow(code(item))).length,
    deploy: items.filter((item) => inList(item, "queue") && waitsForDeploy(code(item))).length,
    deploying: items.filter((item) => inList(item, "queue") && code(item) === "deploying").length,
    pending: items.filter((item) => inList(item, "pending")).length,
    held: items.filter((item) => inList(item, "held")).length,
    merged: items.filter((item) => inList(item, "merged")).length
  };
}

// Whether each of the items was stopped by the owner, by the last label of its last note: read in bounded batches so
// the board asks the job service no more notes at once than it does reports.
export async function stopsAmong(items: readonly Item[]): Promise<Map<number, boolean>> {
  const found = new Map<number, boolean>();

  for (let at = 0; at < items.length; at += ITEM_READS_AT_ONCE) {
    await Promise.all(
      items.slice(at, at + ITEM_READS_AT_ONCE).map(async (item) => {
        found.set(item.id, (await notesOf(item.id)).at(-1)?.labels.kind === "stop");
      })
    );
  }

  return found;
}

// The items held for themselves rather than for a deployment: the ones whose kind of hold the lists are cut by.
const heldOnTheirOwn = (items: readonly Item[], places: Places): Item[] =>
  items.filter((item) => item.state === "held" && !heldForDeploy(item.state, placeOfItem(places, item.id).state));

// Whether each of them was stopped, read for the items the owner's stop can still make a hold of: those not waiting
// for an item that has not ended, whose kind no note changes.
function heldStops(items: readonly Item[], places: Places): Promise<Map<number, boolean>> {
  return stopsAmong(heldOnTheirOwn(items, places).filter((item) => heldKindOf(item, false) !== "follow"));
}

// Each item as its line on the board reads it: the reports of the ones given, which are the finished and the held,
// and why a held one was set aside, by its last note: the owner's stop, or a plain hold. The reports and the held
// items' stop notes are read together, never one after the other. The stops come back with the rows, since the lists
// are cut by them.
async function boardRows(
  items: readonly Item[],
  reported: readonly Item[],
  underWay: ReadonlyMap<number, JobUnderWay>,
  all: Items,
  raised: RaisedLines,
  places: Places,
  full: boolean
): Promise<{ rows: Map<number, TodoItem>; stops: Stops }> {
  const [reports, stopped] = await Promise.all([boardReports(reported), heldStops(items, places)]);
  const children = mergedChildrenOf(all);
  const rows = await withWaitingOn(items.map((item) => itemOf(item, placeOfItem(places, item.id), reports.get(item.id) ?? [], null, underWay.get(item.id) ?? null, stopped.get(item.id) ?? false, all, raised, children)));

  return { rows: new Map((full ? rows : rows.map(listItem)).map((row) => [row.id, row])), stops: stopped };
}

/**
 * Some of the board's lines, each as the board reads it and with the list it stands in, for a word naming the items
 * it moved (docs/web.md, the TODO panel's section). A number with no item behind it is left out.
 */
export async function readBoardRows(ids: readonly number[], account: number | null = null): Promise<TodoBoardRow[]> {
  if (ids.length === 0) return [];

  const [read, underWay, places] = await Promise.all([
    jobCall(job().GET("/items", { params: { query: { ids: [...new Set(ids)].sort((one, other) => one - other).join(","), limit: 500 } } })),
    jobsUnderWay(),
    readPlaces(ids)
  ]);
  const page = { ...read, items: read.items.filter((item) => onBoard(item) && (account === null || itemOfAccount(item.labels, account))) };
  const [all, raised] = await Promise.all([mergesAmong(page.items), readRaisedLines()]);
  const reported = [...new Set([...page.items.filter((item) => listOfState(item, all) === "done"), ...heldOnTheirOwn(page.items, places)])];
  const { rows, stops } = await boardRows(page.items, reported, underWay, all, raised, places, false);

  return page.items.flatMap((item) => {
    const row = rows.get(item.id);

    return row === undefined ? [] : [{ list: rowList(item, all, places, stops), item: row }];
  });
}

async function itemsInOrder(ids: readonly number[]): Promise<Item[]> {
  if (ids.length === 0) return [];

  const page = await jobCall(job().GET("/items", { params: { query: { ids: [...new Set(ids)].sort((one, other) => one - other).join(","), limit: 500 } } }));

  return [...page.items].sort(byQueueOrder);
}

/**
 * The lists the panel stands on, read from bmo-job: the queue, what waits on the owner, what is set aside and what
 * is finished, narrowed by its conditions and its search. The items are read whole in one walk; a finished item
 * beyond the page in hand is not read at all. Asked by number, it reads those items alone, whatever their scope, with
 * every finished one of them on the page.
 */
export async function readTodoBoard(
  input: { limit?: number; query?: string | null; conditions?: TodoConditions; account?: number | null; ids?: readonly number[] | null } = {}
): Promise<TodoBoard> {
  const ids = input.ids ?? null;
  const limit = ids?.length ?? input.limit ?? DONE_PAGE_SIZE;
  const query = input.query ?? null;
  const conditions = input.conditions ?? NO_CONDITIONS;
  const account = input.account ?? null;
  // A member's board holds the items their own supervisors filed alone (docs/web.md, the TODO panel's section).
  const [read, queues, underWay, awaiting] = await Promise.all([
    ids !== null ? itemsInOrder(ids) : account === null ? allItems() : allItems({ label: `${ACCOUNT_LABEL}=${account}` }),
    readQueues(),
    jobsUnderWay(),
    awaitingItems(conditions)
  ]);
  const items = read.filter((item) => (ids !== null || onBoard(item)) && (account === null || itemOfAccount(item.labels, account)));
  // Where every item is in hand, the merges' carriers and the lines raised from notes are found among them.
  const all = ids === null ? byNumber(items) : await mergesAmong(items);
  const raised = ids === null ? raisedLinesAmong(items) : await readRaisedLines();
  // No item's line carries its unfinished note, so the condition on one reads the reports of every finished item,
  // kept as the page's are (docs/boundary.md, 「Gaps the console meets」).
  const reports = conditions.unfinished === null ? new Map<number, Report[]>() : await boardReports(items.filter((item) => isFinished(item, all)));
  const matching = items.filter((item) => meets(item, conditions, { awaiting, all, reports, raised }));
  // The finished and discarded lists are cut by bmo-job's state alone, and both are searched before their page is
  // taken, so the rows this reading will draw are known before anything is asked of the agency.
  const finished = matching.filter((item) => listOfState(item, all) === "done").sort((one, other) => other.id - one.id);
  const finishedFound = query === null
    ? finished
    : filterRecords(finished, (item) => [{ label: "", text: `#${item.id} ${item.title} ${item.state}`, shown: true }], query);
  const page = finishedFound.slice(0, limit);
  const dropped = matching.filter((item) => listOfState(item, all) === "dropped").sort((one, other) => other.id - one.id);
  const droppedFound = query === null
    ? dropped
    : filterRecords(dropped, (item) => [{ label: "", text: `#${item.id} ${item.title} ${item.state}`, shown: true }], query);
  const droppedPage = droppedFound.slice(0, limit);
  // Where an item stands is the agency's one answer, and one reading asks it only for the rows it is about to draw:
  // the work that has not ended, which the queue, the holds, the merges and what waits on the owner are made of, and
  // the finished rows this board's page holds. A finished row behind the page is never drawn, so nothing asks where it
  // stands, nor builds its row (docs/web.md, the TODO panel's section; docs/boundary.md, 「Gaps the console meets」).
  const unended = matching.filter((item) => !isFinished(item, all));
  const places = await readPlaces([...unended, ...page, ...droppedPage].map((item) => item.id));
  const [{ rows, stops }, reasons] = await Promise.all([
    boardRows([...unended, ...page, ...droppedPage], [...page, ...droppedPage, ...heldOnTheirOwn(unended, places)], underWay, all, raised, places, query !== null),
    dropReasons(droppedPage)
  ]);
  for (const [id, reason] of reasons) {
    const row = rows.get(id);

    if (row !== undefined) row.dropReason = reason;
  }
  const found = (row: TodoItem) => query === null || filterRecords([row], (one) => todoSearchFields(wording, one, [], undefined), query).length > 0;
  const listed = (name: List, from: readonly Item[]) =>
    from.filter((item) => rowList(item, all, places, stops) === name).flatMap((item) => rows.get(item.id) ?? []).filter(found);
  const choices: TodoChoices = {
    workers: [...new Set(items.map((item) => item.assigneeName ?? WORKER_AGENT))],
    chats: [],
    requesters: [...new Set(items.flatMap((item) => (item.requesterName === null ? [] : [item.requesterName])))]
  };
  const deployHeld = firstDeployHold(queues);

  return {
    queue: listed("queue", unended),
    pending: listed("pending", unended),
    held: listed("held", unended),
    merged: listed("merged", unended),
    done: page.flatMap((item) => rows.get(item.id) ?? []),
    doneTotal: finishedFound.length,
    dropped: droppedPage.flatMap((item) => rows.get(item.id) ?? []),
    droppedTotal: droppedFound.length,
    choices,
    standing: standingOf(unended, all, places, stops),
    paused: queues.length > 0 && queues.every((queue) => queue.state === "paused"),
    deployHold: deployHeld === null ? null : holdOf(deployHeld.hold)
  };
}

/**
 * Every finished item whose unfinished note still stands, newest first, with the note's numbered strands: the choices
 * the raising form offers beside the note being viewed. No item's line carries its note, so the reports of every
 * finished item are read as the unfinished condition reads them, each kept a minute while the item is unchanged (docs/web.md,
 * the TODO panel's section).
 */
export async function readStandingNotes(): Promise<StandingNote[]> {
  const items = (await allItems()).filter(onBoard);
  const all = byNumber(items);
  const finished = items.filter((item) => isFinished(item, all)).sort((one, other) => other.id - one.id);
  const reports = await boardReports(finished);
  const raised = raisedLinesAmong(items);

  return finished.flatMap((item) => {
    const note = unfinishedOf(item, reports.get(item.id) ?? [], raised.get(item.id));

    return unfinishedState(note) === "open" ? [{ id: item.id, title: item.title, strands: noteStrands(note.unfinished ?? "") }] : [];
  });
}
