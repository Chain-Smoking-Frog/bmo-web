import { afterEach, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { Asked } from "../../support/units";
import type { ItemPlaceState, JobWait, TodoItem } from "../../../apps/web/shared/types";

// The board the TODO panel stands on, read from a stand-in bmo-job: its items, the queues they wait in, and an
// item's notes and reports; and from a stand-in agency, the jobs under way for them. What is pinned here is how those readings become the rows the panel shows: which list
// each item stands in, what a row carries, how the conditions and a search narrow it, and what the board says of
// the queues' pause and holds.

interface Item {
  id: number;
  title: string;
  brief: string;
  goal: string | null;
  background: string | null;
  conversation: { messageId: number | null; speakerName: string; at: number; text: string }[];
  queueName: string;
  priority: number;
  state: string;
  assigneeName: string | null;
  requesterName: string | null;
  labels: Record<string, string>;
  approvals: { callerName: string | null; kind: "approval" | "recommendation"; at: number }[];
  createdAt: number;
  changedAt: number;
  endedAt: number | null;
  leaseId: number | null;
  mergedInto: number | null;
  position: number;
  scope: string | null;
  hold: { reason: string; callerName: string | null; at: number } | null;
  noticesOff: { reason: string; callerName: string | null; at: number } | null;
}

function item(id: number, over: Partial<Item> = {}): Item {
  return {
    id,
    title: `Item ${id}`,
    brief: `Do item ${id}`,
    goal: null,
    background: null,
    conversation: [],
    queueName: "default",
    priority: id,
    state: "open",
    assigneeName: null,
    requesterName: "owner",
    labels: {},
    approvals: [{ callerName: "owner", kind: "approval", at: 1_790_000_000_000 }],
    createdAt: 1_790_000_000_000,
    changedAt: 1_790_000_000_000,
    endedAt: null,
    leaseId: null,
    mergedInto: null,
    position: id,
    scope: null,
    hold: null,
    noticesOff: null,
    ...over
  };
}

const held = {
  items: [] as Item[],
  notes: new Map<number, Record<string, unknown>[]>(),
  reports: new Map<number, Record<string, unknown>[]>(),
  queues: [{ name: "default", state: "open", holds: [] as Record<string, unknown>[], leasedCount: 0, openCount: 0, changedAt: 0 }],
  jobs: [] as { id?: number; itemId: number; state: string; heldFor: string | null; agentName?: string | null; review?: unknown }[],
  questions: [] as { id: number; itemId: number | null; addressee: "person" | "supervisor"; state: string }[],
  // Where the agency says each item stands, by its number, and the calls that asked for it. An item the test says
  // nothing of is answered as one nothing was read of.
  places: new Map<number, Record<string, unknown>>(),
  asks: [] as number[][],
  placesDown: false,
  // Whether a list read asked by item number fails: the road the items one item's wait names are read by.
  idsDown: false,
  // A test's gate on the agency's answer to where items stand, laid down by `answersHeldUntilAllArrive` and read by
  // the tests it gates. Null while no test holds an answer open.
  gate: null as { expected: number; above: number; held: number; answered: number; order: number[]; wakes: (() => void)[] } | null,
  // How long the stand-in holds a report or note read, how many of each stand unanswered now and at the most, and
  // how many note reads arrived while a report read was unanswered: how a test pins how many the board opens at once
  // and that the two kinds start together.
  delays: { notes: 0, reports: 0 },
  inFlight: { notes: 0, reports: 0 },
  mostInFlight: { notes: 0, reports: 0 },
  notesWhileReports: 0
};

// The agency's row for one item: what the test laid down beside it, else the row it answers for an item it read
// nothing of (its `docs/api.md`, 「item states」).
function agencyRow(id: number, state = "unread"): Record<string, unknown> {
  return held.places.get(id) ?? {
    item: id,
    state,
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

// Where the agency says an item stands, laid down for a test: the code the test names always says it, so laying a
// place again moves the item, and what was laid down beside it — its commits, its job, who holds it — stands on.
function stands(id: number, state: string, over: Record<string, unknown> = {}): void {
  const facts = { ...(held.places.get(id) ?? {}), ...over };

  delete facts["state"];
  held.places.set(id, { ...agencyRow(id, state), ...facts, state });
}

function stand(items: Item[]): void {
  held.items = items;
}

type Gate = NonNullable<typeof held.gate>;

/** Lays a gate on the agency's answer to where items stand: every call naming none but items above `above` is held
 * open on the wire until `pages` of them have arrived, so a reading that asks its pages one after another answers none
 * of them. An item below `above` belongs to no reading that gates, so a call another reading left on the wire is
 * answered at once and counted nowhere. What the gate keeps as `order` is, for each call it held, how many of its own
 * answers it had already written when that call arrived: all zeroes says every page was on the wire before the first
 * answer. */
function answersHeldUntilAllArrive(pages: number, above: number): Gate {
  const gate: Gate = { expected: pages, above, held: 0, answered: 0, order: [], wakes: [] };

  held.gate = gate;

  return gate;
}

// Holds one answer until the calls the gate expects have all arrived. The wait is bounded: a reading that never fills
// the count is answered on the bound and fails on what the gate kept, rather than waiting on nothing.
function heldUntilAllArrive(gate: Gate): Promise<void> {
  gate.held += 1;

  if (gate.held >= gate.expected) {
    gate.wakes.splice(0).forEach((wake) => wake());

    return Promise.resolve();
  }

  return Promise.race([new Promise<void>((wake) => gate.wakes.push(wake)), Bun.sleep(250)]);
}

// The calls naming none but items above `bound`: how a test tells its own reading's calls from one another reading
// left on the wire.
function askedAbove(bound: number): number[][] {
  return held.asks.filter((named) => named.length > 0 && named.every((id) => id > bound));
}

// One item's notes or reports as the stand-in answers them, held for the test's delay and counted while unanswered.
async function readOf(kind: "notes" | "reports", body: unknown): Promise<Response> {
  held.inFlight[kind] += 1;
  held.mostInFlight[kind] = Math.max(held.mostInFlight[kind], held.inFlight[kind]);

  if (kind === "notes" && held.inFlight.reports > 0) held.notesWhileReports += 1;

  if (held.delays[kind] > 0) await Bun.sleep(held.delays[kind]);

  held.inFlight[kind] -= 1;

  return answer(body);
}

const job = standIn("JOB", async (asked: Asked) => {
  const url = new URL(asked.path, "http://job");
  const one = /^\/items\/(\d+)(\/notes|\/reports)?$/.exec(url.pathname);

  if (url.pathname === "/items") {
    const ids = url.searchParams.get("ids");

    if (held.idsDown && ids !== null) return answer({ code: "service-unavailable", error: "the list answers nothing" }, 503);

    const state = url.searchParams.get("state");
    const listed = ids === null ? held.items : held.items.filter((row) => ids.split(",").includes(String(row.id)));

    return answer({ items: state === null ? listed : listed.filter((row) => row.state === state), more: false });
  }

  if (one !== null) {
    const id = Number(one[1]);
    const row = held.items.find((entry) => entry.id === id);

    if (one[2] === "/notes") return await readOf("notes", { items: held.notes.get(id) ?? [], more: false });
    if (one[2] === "/reports") return await readOf("reports", { items: held.reports.get(id) ?? [], more: false });

    return row === undefined ? answer({ code: "not-found", error: "no such item" }, 404) : answer(row);
  }

  if (url.pathname === "/queues") return answer({ items: held.queues, more: false });

  // The questions, filtered as bmo-job filters them: by state, and by addressee.
  if (url.pathname === "/questions") {
    const state = url.searchParams.get("state");
    const addressee = url.searchParams.get("addressee");

    return answer({ items: held.questions.filter((one) => one.state === state && one.addressee === addressee), more: false });
  }

  return answer({ code: "no-route", error: "no route" }, 404);
});

// The agency answers the jobs under way, its `running` filter asking for those starting, running or reviewing, the
// queue's standing with the reasons the test lays down, and where each item stands.
const agency = standIn("AGENCY", async (asked: Asked) => {
  const url = new URL(asked.path, "http://agency");

  // Every item the call named is answered once, as the agency answers them; an item nothing was laid down for is
  // answered as one nothing was read of.
  if (url.pathname === "/item-states") {
    if (held.placesDown) return answer({ code: "service-unavailable", error: "the agency answers nothing" }, 503);

    const named = (url.searchParams.get("itemIds") ?? "").split(",").filter((one) => one !== "").map(Number);

    held.asks.push(named);

    const gate = held.gate;

    if (gate !== null && named.length > 0 && named.every((id) => id > gate.above)) {
      gate.order.push(gate.answered);
      await heldUntilAllArrive(gate);
      gate.answered += 1;
    }

    return answer({ readAt: 1_790_000_000_000, items: named.map((id) => agencyRow(id)) });
  }

  if (url.pathname !== "/jobs") return answer({ code: "no-route", error: "no route" }, 404);

  const itemId = url.searchParams.get("itemId");

  return answer({ items: held.jobs.filter((one) => itemId === null || String(one.itemId) === itemId), more: false });
});

// A wait as the agency answers it: the orderer's two words, and the parts read from the one it named, each carrying
// only the keys of its own form, as the agency writes them.
function waits(named: string, parts: { kind: string; raw: string; item?: number; seat?: string; at?: number }[], reason: string | null = null): Record<string, unknown> {
  return { named, reason, parts: parts.map((one) => ({ come: false, ...one })) };
}

afterEach(() => {
  held.jobs = [];
  held.places.clear();
  held.asks = [];
  held.placesDown = false;
  held.idsDown = false;
  held.gate = null;
  held.delays = { notes: 0, reports: 0 };
  held.inFlight = { notes: 0, reports: 0 };
  held.mostInFlight = { notes: 0, reports: 0 };
  held.notesWhileReports = 0;
});

const { mergedChildrenOf, readBoardRows, readStandingNotes, readTodoBoard, readTodoItem, readTodoItems, readTodoNotes, readPlaces, searchedFor, doneLimit } = await import("../../../apps/web/server/utils/todos");
const { NO_CONDITIONS } = await import("../../../apps/web/app/domain/todos");

const ids = (rows: { id: number }[]) => rows.map((row) => row.id);

describe("the lists each item stands in", () => {
  test("the queue, what waits on approval, what is set aside, what is merged, what was discarded and what is finished", async () => {
    stand([
      item(1),
      item(2, { state: "draft", approvals: [] }),
      item(3, { state: "done" }),
      item(4, { state: "merged", mergedInto: 1, endedAt: 1_790_000_030_000 }),
      // Merged into an item already finished, and so finished with it; and merged into one that was merged on.
      item(8, { state: "merged", mergedInto: 3 }),
      item(9, { state: "merged", mergedInto: 4 }),
      item(5, { state: "dropped", endedAt: 1_790_000_060_000 }),
      item(6, { state: "held" }),
      // An item that opened by itself under an unattended label carries no approval and is past approval all the same.
      item(7, { state: "open", approvals: [], labels: { lane: "pr-review" } })
    ]);
    // The note a drop was made with, and one written after it, which is no reason for it.
    held.notes.set(5, [
      { id: 4, itemId: 5, actorName: "owner", text: "carried elsewhere", createdAt: 1_790_000_060_000, labels: {} },
      { id: 5, itemId: 5, actorName: "owner", text: "a later word", createdAt: 1_790_000_090_000, labels: {} }
    ]);

    const board = await readTodoBoard();

    held.notes.delete(5);
    expect(ids(board.queue)).toEqual([1, 7]);
    expect(ids(board.pending)).toEqual([2]);
    expect(ids(board.held)).toEqual([6]);
    // An item merged into an unfinished one waits on it, through every merge between them; one whose carrier is
    // finished is finished with it.
    expect(ids(board.merged)).toEqual([4, 9]);
    expect(board.merged.map((row) => row.done)).toEqual([false, false]);
    expect(board.merged[0]).toMatchObject({ mergedInto: 1, mergedIntoTitle: "Item 1", mergedAt: 1_790_000_030 });
    expect(board.queue[0]!.mergedFrom).toEqual([{ id: 4, title: "Item 4", done: false }]);
    // What was discarded is finished without being done, so it stands apart from what was, with its reason.
    expect(ids(board.done)).toEqual([8, 3]);
    expect(board.done[0]).toMatchObject({ done: true, mergedInto: 3 });
    expect(board.doneTotal).toBe(2);
    expect(ids(board.dropped)).toEqual([5]);
    expect(board.dropped[0]).toMatchObject({ done: true, status: "dropped", dropReason: "carried elsewhere" });
    expect(board.droppedTotal).toBe(1);
    expect(board.standing).toEqual({ queue: 2, running: 0, deploy: 0, deploying: 0, pending: 1, held: 1, merged: 2 });
    expect(board.queue.find((one) => one.id === 7)).toMatchObject({ approved: false, awaitingApproval: false });
  });

  test("an item filed under a project's scope stands on no list, in no row read by number and among no note to raise from", async () => {
    const unfinished = { unfinished: "one thing is left" };

    stand([
      item(1, { scope: "7" }),
      item(2, { scope: "project:3" }),
      item(3, { state: "done", scope: "project:3", labels: unfinished }),
      item(4, { state: "done", labels: unfinished })
    ]);

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([1]);
    expect(ids(board.done)).toEqual([4]);
    expect(board.doneTotal).toBe(1);
    expect(board.standing).toMatchObject({ queue: 1 });
    expect((await readBoardRows([1, 2, 3])).map((row) => row.item.id)).toEqual([1]);
    expect(ids(await readStandingNotes())).toEqual([4]);
  });

  test("a board asked by number holds those items alone, a project's among them, in the queue's order", async () => {
    stand([
      item(1, { scope: "7" }),
      item(2, { scope: "project:3", position: 2, priority: 0 }),
      item(3, { scope: "project:3", position: 1, priority: 0 }),
      item(4, { state: "done", scope: "project:3" }),
      item(5, { state: "done", scope: "project:3" }),
      item(6, { scope: "project:3" })
    ]);

    const board = await readTodoBoard({ ids: [2, 3, 4, 5], limit: 1 });

    expect(ids(board.queue)).toEqual([3, 2]);
    expect(ids(board.done)).toEqual([5, 4]);
    expect(ids((await readTodoBoard()).queue)).toEqual([1]);
    expect(ids((await readTodoBoard({ ids: [] })).queue)).toEqual([]);
  });

  test("a member asking by number reads their own items alone", async () => {
    stand([item(2, { scope: "project:3", labels: { account: "8" } }), item(3, { scope: "project:3", labels: { account: "9" } })]);

    expect(ids((await readTodoBoard({ ids: [2, 3], account: 8 })).queue)).toEqual([2]);
  });

  test("an item held until its merged commit's batch deployment stands in the queue as waiting, its phase read", async () => {
    stand([item(33, { state: "held", labels: { "hold-after-deploy": "def456" } })]);
    stands(33, "awaiting-deploy", { commit: "def456", waitingCommits: [{ repository: null, commit: "def456" }] });

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([33]);
    expect(board.queue[0]).toMatchObject({
      place: { state: "awaiting-deploy", waitingCommits: [{ repository: null, commit: "def456" }] },
      heldKind: null
    });
  });

  test("an open item whose close merged its commit is counted apart as waiting for its deployment", async () => {
    stand([item(34, { state: "open" }), item(35, { state: "open" }), item(36, { state: "open" }), item(37, { state: "open" }), item(38, { state: "open" })]);
    stands(34, "awaiting-deploy", { commit: "aaa111", waitingCommits: [{ repository: null, commit: "aaa111" }] });
    stands(35, "awaiting-deploy", { repository: "repo-b", commit: "bbb222", waitingCommits: [{ repository: "repo-b", commit: "bbb222" }] });
    // A repository's close still under way keeps the change from waiting to go live, whatever the others left merged.
    stands(37, "closing", { repository: "repo-a", commit: "ccc333", waitingCommits: [] });
    stands(38, "awaiting-deploy", { repository: "repo-a", commit: "ccc333", waitingCommits: [{ repository: "repo-a", commit: "ccc333" }] });

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([34, 35, 36, 37, 38]);
    // The close still checking its change is the item's own job at work, so its line counts as running; the three
    // whose commits wait count as waiting on their deployments, and none is being put live.
    expect(board.standing).toMatchObject({ queue: 5, running: 1, deploy: 3, deploying: 0 });
  });

  test("an item whose close merged counts as waiting for its deployment while its job still goes, never as running", async () => {
    stand([item(34, { state: "leased" }), item(36, { state: "leased" })]);
    stands(34, "awaiting-deploy", { commit: "aaa111", job: 1, waitingCommits: [{ repository: null, commit: "aaa111" }] });
    stands(36, "working", { job: 2 });
    held.jobs = [
      { id: 1, itemId: 34, state: "reviewing", heldFor: null },
      { id: 2, itemId: 36, state: "running", heldFor: null }
    ];

    expect((await readTodoBoard()).standing).toMatchObject({ queue: 2, running: 1, deploy: 1 });
  });

  // The queue's figures and its rows' words are read off the same answer: a job the agency lists as under way says who
  // runs the work, never where the item stands.
  test("the queue's counts follow the places the rows wear their words off, not the jobs under way", async () => {
    stand([1, 2, 3, 4, 5, 6].map((id) => item(id, { state: "leased", leaseId: id })));
    stands(1, "waiting");
    stands(2, "waiting-seat", { heldBy: "bmo" });
    stands(3, "working", { job: 31 });
    stands(4, "reviewing", { job: 41 });
    stands(5, "awaiting-deploy", { job: 51, waitingCommits: [{ repository: null, commit: "aaa111" }] });
    stands(6, "deploying", { waitingCommits: [{ repository: null, commit: "bbb222" }] });
    held.jobs = [1, 2, 3, 4, 5, 6].map((id) => ({ itemId: id, state: "running", heldFor: null }));

    const board = await readTodoBoard();

    expect(board.standing).toMatchObject({ queue: 6, running: 2, deploy: 2, deploying: 1 });
  });

  test("an item its job held only until its commit goes live stands in the queue as waiting, never set aside", async () => {
    stand([item(31, { state: "held", labels: { "hold-after-deploy": "abc123" } }), item(32, { state: "held" })]);
    stands(31, "awaiting-deploy", { commit: "abc123", waitingCommits: [{ repository: null, commit: "abc123" }] });
    stands(32, "held", { heldBy: "bmo" });

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([31]);
    expect(ids(board.held)).toEqual([32]);
    expect(board.queue[0]).toMatchObject({
      place: { state: "awaiting-deploy", waitingCommits: [{ repository: null, commit: "abc123" }] },
      heldKind: null
    });
  });

  test("a draft waits on the owner, one the chat agent recommended among them; an approved one stands in the queue", async () => {
    stand([
      item(11, { state: "draft", approvals: [{ callerName: "chat", kind: "recommendation", at: 1_790_000_000_000 }] }),
      item(12, { state: "open", approvals: [{ callerName: "chat", kind: "recommendation", at: 1_790_000_000_000 }, { callerName: "ahas", kind: "approval", at: 1_790_000_001_000 }] })
    ]);

    const board = await readTodoBoard();

    expect(ids(board.pending)).toEqual([11]);
    expect(board.pending[0]).toMatchObject({ approved: false, awaitingApproval: true, recommended: true });
    expect(ids(board.queue)).toEqual([12]);
    expect(board.queue[0]).toMatchObject({ approved: true, awaitingApproval: false, recommended: true });
  });

  test("an unattended item that is leased and running stands in the queue as running, never among what waits on approval", async () => {
    stand([item(21, { state: "leased", leaseId: 9, approvals: [], labels: { lane: "pr-review" } })]);
    stands(21, "working", { job: 91 });
    held.jobs = [{ itemId: 21, state: "running", heldFor: null }];

    const board = await readTodoBoard();

    expect(ids(board.pending)).toEqual([]);
    expect(ids(board.queue)).toEqual([21]);
    expect(board.queue[0]).toMatchObject({ place: { state: "working", job: 91 }, approved: false, awaitingApproval: false });
  });

  test("a leased item stands in the queue; a held one stands among the holds", async () => {
    stand([item(1, { state: "leased", leaseId: 4 }), item(2, { state: "held" })]);

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([1]);
    expect(board.queue.map((row) => [row.id, row.status, row.done])).toEqual([[1, "leased", false]]);
    expect(ids(board.held)).toEqual([2]);
    // A plain hold has no kind of its own, so it reads as a plain hold rather than a wind-down.
    expect(board.held[0]!.heldKind).toBeNull();
  });

  test("a leased item's place is its job's: none before the job is written, waiting on a seat, at work, under review", async () => {
    stand([1, 2, 3, 4, 5].map((id) => item(id, { state: "leased", leaseId: id })));
    stands(1, "waiting");
    stands(2, "waiting-seat", { heldBy: "bmo" });
    stands(3, "starting", { job: 31 });
    stands(4, "working", { job: 41 });
    stands(5, "reviewing", { job: 51 });
    held.jobs = [
      { itemId: 2, state: "starting", heldFor: "it waits for the agent agent-a of the coder role", agentName: "  " },
      { itemId: 3, state: "starting", heldFor: null, agentName: "worker-03" },
      { itemId: 4, state: "running", heldFor: null, agentName: "worker-04" },
      { itemId: 5, state: "reviewing", heldFor: null }
    ];

    const board = await readTodoBoard();

    // The places are read once the items are in hand, so the jobs are not the last call the board makes; what is
    // pinned here is that they were asked for with the agency's own filter for a job under way.
    expect(agency.asked.some((one) => one.path.includes("/jobs") && one.path.includes("running=true"))).toBe(true);
    // The jobs are read for the agent each runs on, which no label of the item says; where a job stands is the item's
    // place, which the agency answers beside the row.
    expect(board.queue.map((row) => [row.id, row.place.state, row.jobAgent])).toEqual([
      [1, "waiting", null],
      [2, "waiting-seat", null],
      [3, "starting", "worker-03"],
      [4, "working", "worker-04"],
      [5, "reviewing", null]
    ]);
    // The running tab counts the lines a job runs on now, never one waiting for its seat nor one leased with no job
    // yet.
    expect(board.standing).toMatchObject({ queue: 5, running: 3 });
    expect((await readTodoItem(2))?.place.state).toBe("waiting-seat");
    expect((await readTodoItems([1, 5])).map((row) => row.place.state)).toEqual(["waiting", "reviewing"]);
  });

  test("what the job under way waits on reaches every reading whole, as the agency answered the kind of it", async () => {
    // The console words a wait itself, from the kind and its facts, so nothing the answer carries may be dropped on the
    // way to a screen: neither the moment the wait began nor how far the thing it stands on has come (docs/web.md, the
    // TODO panel's section).
    const waiting: JobWait = {
      for: "background-work",
      since: 1_790_000_000_000,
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
      waits: [{ id: "run-a", kind: "shell", description: "photo test of the album screen", command: "bun run shot", since: 1_790_000_000_000, lastWroteAt: 1_790_000_060_000, passed: 7, failed: 1 }]
    };

    stand([item(7, { state: "leased", leaseId: 7 }), item(8)]);
    stands(7, "working", { job: 71, jobWaiting: waiting });
    held.jobs = [{ itemId: 7, state: "running", heldFor: null }];

    expect((await readTodoBoard()).queue[0]?.place.jobWaiting).toEqual(waiting);
    expect((await readTodoItem(7))?.place.jobWaiting).toEqual(waiting);
    // An item nothing answered for waits on nothing as far as the console knows, and its row says no wait of its
    // own for.
    expect((await readTodoItem(8))?.place.jobWaiting).toBeNull();
  });

  test("a review wait, a stalled job and a looping check reach every reading whole, and an older agency's answer says none", async () => {
    const review: JobWait = {
      for: "review",
      since: 1_790_000_000_000,
      resting: null,
      seat: null,
      checkout: null,
      service: null,
      question: null,
      parked: false,
      check: "promises",
      orderer: "bmo",
      owes: null,
      reason: null,
      said: null,
      waits: []
    };
    const stalled = { since: 1_790_000_100_000 };
    const looping = { command: "bmo check", runs: 6, failed: 1, since: 1_790_000_000_000, changedAt: 1_789_999_000_000 };

    stand([item(7, { state: "leased", leaseId: 7 }), item(8, { state: "leased", leaseId: 8 })]);
    stands(7, "reviewing", { job: 71, jobWaiting: review, jobStalled: stalled, jobLooping: looping });
    stands(8, "working", { job: 81 });
    held.jobs = [
      { itemId: 7, state: "reviewing", heldFor: null },
      { itemId: 8, state: "running", heldFor: null }
    ];

    const marked = (await readTodoItem(7))?.place;

    expect(marked?.jobWaiting).toEqual(review);
    expect(marked?.jobStalled).toEqual(stalled);
    expect(marked?.jobLooping).toEqual(looping);

    // An agency that answers none of those keys is read as one with no mark, and a wait it tells without the review's
    // facts is read with those facts null.
    const older = held.places.get(8) as Record<string, unknown>;

    delete older["jobStalled"];
    delete older["jobLooping"];
    older["jobWaiting"] = { for: "seat", since: 1, resting: null, seat: "coder", checkout: null, service: null, question: null, parked: null, waits: [] };

    const plain = (await readTodoItem(8))?.place;

    expect(plain?.jobStalled).toBeNull();
    expect(plain?.jobLooping).toBeNull();
    expect(plain?.jobWaiting).toMatchObject({ for: "seat", check: null, orderer: null, owes: null, reason: null, said: null });
  });

  test("an item the owner stopped stands in the queue until its run has ended, and among the holds after", async () => {
    stand([item(6, { state: "held" })]);
    held.notes.set(6, [{ id: 3, itemId: 6, actorName: "owner", text: "wrong direction", createdAt: 1_790_000_000_000, labels: { kind: "stop" } }]);
    held.jobs = [{ itemId: 6, state: "running", heldFor: null }];
    stands(6, "stopping", { job: 61 });

    let board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([6]);
    expect(board.held).toEqual([]);
    expect(board.queue[0]).toMatchObject({ place: { state: "stopping", job: 61 }, heldKind: "stop" });
    expect(board.standing).toMatchObject({ queue: 1, running: 1, held: 0 });

    held.jobs = [];
    stands(6, "held", { heldBy: "owner", job: null });
    board = await readTodoBoard();
    expect(ids(board.queue)).toEqual([]);
    expect(ids(board.held)).toEqual([6]);
    expect(board.held[0]).toMatchObject({ place: { state: "held", job: null }, heldKind: "stop" });
    held.notes.delete(6);
  });

  // Only a hold the owner ordered stands among the holds: the console's own hold carries its mark under the moment of
  // the hold, and a stop is told by its note. A hold that waits for an item not ended yet, or that a supervisor or the
  // agency took, is in the queue, with the kind that tells which (docs/web.md, the TODO panel's section).
  test("only the owner's holds stand among the holds, and the others wait in the queue by their kind", async () => {
    const hold = (at: number, waitsFor: Record<string, unknown>[] = []) => ({ reason: "later", callerName: "agent-a", at, waitsFor });
    const waiting = { item: 5, until: "live", outcome: null, endedAt: null };

    stand([
      item(1, { state: "held", hold: hold(100), labels: { "held-by-owner": "100" } }),
      item(2, { state: "held", hold: hold(200), labels: { "held-by-owner": "100" } }),
      item(3, { state: "held", hold: hold(300, [waiting]), labels: { "held-by-owner": "300" } }),
      item(4, { state: "held", hold: hold(400, [{ ...waiting, outcome: "met", endedAt: 1 }]) }),
      item(5, { state: "held", hold: hold(500) }),
      item(6, { state: "held" })
    ]);
    held.notes.set(5, [{ id: 3, itemId: 5, actorName: "owner", text: "wrong direction", createdAt: 1_790_000_000_000, labels: { kind: "stop" } }]);

    try {
      const board = await readTodoBoard();

      expect(ids(board.held)).toEqual([1, 5, 6]);
      expect(board.held.map((row) => row.heldKind)).toEqual([null, "stop", null]);
      expect(ids(board.queue)).toEqual([2, 3, 4]);
      expect(board.queue.map((row) => row.heldKind)).toEqual(["check", "follow", "check"]);
      expect(board.queue.map((row) => row.status)).toEqual(["held", "held", "held"]);
      expect(board.standing).toMatchObject({ queue: 3, held: 3 });
    } finally {
      held.notes.delete(5);
    }
  });

  test("a running job's row names the agent the job runs on, never the item's label", async () => {
    stand([
      item(1, { state: "leased", leaseId: 1, labels: { agent: "agent-b" } }),
      item(2, { state: "open", labels: { agent: "agent-b" } })
    ]);
    held.jobs = [{ id: 40, itemId: 1, state: "running", heldFor: null, agentName: "agent-a" }];

    const board = await readTodoBoard();

    expect(board.queue.map((row) => [row.id, row.agent, row.jobAgent])).toEqual([[1, "agent-b", "agent-a"], [2, "agent-b", null]]);
    expect((await readTodoItem(1))?.jobAgent).toBe("agent-a");
  });

  test("a running job's row carries its stages' seats in order, never those of a job the place does not name", async () => {
    stand([1, 2].map((id) => item(id, { state: "leased", leaseId: id })));
    stands(1, "working", { job: 41, stage: 2, stages: 3 });
    stands(2, "working", { job: 52, stage: 1, stages: 2 });
    const review = { stageSeats: [{ key: "investigation" }, null, { key: "verification" }] };
    held.jobs = [
      { id: 41, itemId: 1, state: "running", heldFor: null, review },
      { id: 51, itemId: 2, state: "running", heldFor: null, review }
    ];

    const keys = (seats: TodoItem["jobStageSeats"]) => seats?.map((seat) => seat?.key ?? null);
    const board = await readTodoBoard();

    expect(board.queue.map((row) => [row.id, keys(row.jobStageSeats)])).toEqual([[1, ["investigation", null, "verification"]], [2, []]]);
    expect(keys((await readTodoItem(1))?.jobStageSeats)).toEqual(["investigation", null, "verification"]);
  });

  test("a row assigned by a model reads its model and role, and the agent its running job took", async () => {
    stand([
      item(1, { state: "leased", leaseId: 1, labels: { model: "model-a", role: "role-a" } }),
      item(2, { state: "open", labels: { model: "model-a", role: "role-a" } }),
      item(3, { state: "open", labels: { model: "auto", role: "" } })
    ]);
    held.jobs = [{ id: 41, itemId: 1, state: "running", heldFor: null, agentName: "agent-a" }];

    const board = await readTodoBoard();

    expect(board.queue.map((row) => [row.id, row.agent, row.model, row.role, row.jobAgent])).toEqual([
      [1, null, "model-a", "role-a", "agent-a"],
      [2, null, "model-a", "role-a", null],
      [3, null, null, null, null]
    ]);
  });

  test("the finished list is read as far back as the panel asked, and counted whole", async () => {
    stand([1, 2, 3, 4].map((id) => item(id, { state: "done" })));
    job.asked.length = 0;

    const board = await readTodoBoard({ limit: 2 });

    expect(ids(board.done)).toEqual([4, 3]);
    expect(board.doneTotal).toBe(4);
    expect(job.asked.some((one) => one.path === "/items?limit=500")).toBe(true);
  });
});

describe("an item read by its number among its merges", () => {
  test("a merged item waits on the unfinished item carrying it, and that item lists what was merged into it", async () => {
    stand([item(1), item(4, { state: "merged", mergedInto: 1, endedAt: 1_790_000_030_000 }), item(5, { state: "merged", mergedInto: 4 })]);

    expect(await readTodoItem(5)).toMatchObject({ done: false, mergedInto: 4, mergedIntoTitle: "Item 4" });
    expect((await readTodoItem(1))!.mergedFrom).toEqual([{ id: 4, title: "Item 4", done: false }]);
  });

  test("a merged item is finished once the item carrying it is", async () => {
    stand([item(1, { state: "done" }), item(4, { state: "merged", mergedInto: 1 })]);

    expect(await readTodoItem(4)).toMatchObject({ done: true, mergedInto: 1 });
    expect((await readTodoItem(1))!.mergedFrom).toEqual([{ id: 4, title: "Item 4", done: true }]);
  });

  test("several items read at once share one read of the merged list, and only a carrier outside it is read alone", async () => {
    stand([item(1), item(2), item(3, { state: "done" }), item(4, { state: "merged", mergedInto: 1 }), item(5, { state: "merged", mergedInto: 4 }), item(8, { state: "merged", mergedInto: 3 })]);
    job.asked.length = 0;

    const rows = await readBoardRows([2, 4, 5, 8]);

    expect(rows.map((row) => [row.item.id, row.list, row.item.mergedIntoTitle])).toEqual([[2, "queue", null], [4, "merged", "Item 1"], [5, "merged", "Item 4"], [8, "done", "Item 3"]]);
    expect(job.asked.filter((one) => one.path.includes("state=merged"))).toHaveLength(1);
    expect(job.asked.filter((one) => /^\/items\/\d+$/.test(one.path)).map((one) => one.path).sort()).toEqual(["/items/1", "/items/3"]);
  });

  test("the merged children index reads each item's merge once, not once per row", () => {
    const reads = { count: 0 };
    const bases = Array.from({ length: 200 }, (_, at) => {
      const id = at + 1;

      return item(id, id % 2 === 0 ? { state: "merged", mergedInto: 1 } : {});
    });
    // Every access to an item's `mergedInto` is counted, so a scan of all items per row would show here as many
    // times the item count rather than once.
    const counted = bases.map((base) =>
      Object.defineProperty({ ...base }, "mergedInto", {
        enumerable: true,
        get: () => {
          reads.count += 1;
          return base.mergedInto;
        }
      }) as Item
    );
    const index = mergedChildrenOf(new Map(counted.map((one): [number, Item] => [one.id, one])) as never);

    expect(reads.count).toBeLessThanOrEqual(counted.length);
    expect(index.get(1)?.map((one) => one.id)).toEqual(Array.from({ length: 100 }, (_, at) => (at + 1) * 2));
  });
});

describe("the items an item's wait names", () => {
  test("are read beside it, each with its title and where it stands, and one the service does not hold as gone", async () => {
    stand([item(9), item(4, { state: "done" })]);
    stands(9, "waiting", { wait: waits("#4, #7:deploy", [{ kind: "item-end", item: 4, raw: "#4" }, { kind: "item-deploy", item: 7, raw: "#7:deploy" }], "until the release is cut") });
    stands(4, "done");

    expect(await readTodoItem(9)).toMatchObject({
      waitingOn: [
        { item: 4, title: "Item 4", state: "done" },
        // The service holds no item 7, which is what being gone is; its place says nothing was read of it.
        { item: 7, title: null, state: "unread" }
      ]
    });
  });

  test("are asked for once between them, and not asked for at all where the wait names no item", async () => {
    stand([item(9), item(4)]);
    stands(9, "waiting", {
      wait: waits("#4, #4:deploy, @coder-02", [{ kind: "item-end", item: 4, raw: "#4" }, { kind: "item-deploy", item: 4, raw: "#4:deploy" }, { kind: "seat", seat: "coder-02", raw: "@coder-02" }])
    });
    job.asked.length = 0;

    expect((await readTodoItem(9))?.waitingOn).toEqual([{ item: 4, title: "Item 4", state: "unread" }]);
    expect(job.asked.filter((one) => one.path.includes("ids=4"))).toHaveLength(1);

    job.asked.length = 0;
    stands(9, "waiting", { wait: waits("@coder-02, 1700000000000", [{ kind: "seat", seat: "coder-02", raw: "@coder-02" }, { kind: "moment", at: 1_700_000_000_000, raw: "1700000000000" }]) });

    // A wait naming no item is handed back with nothing read for it, which is the same case a seat alone is.
    expect((await readTodoItem(9))?.waitingOn).toBeUndefined();
    expect(job.asked.some((one) => one.path.includes("ids="))).toBe(false);
  });

  test("stand unread where the read of them failed, which is no answer that they are gone", async () => {
    stand([item(9), item(4)]);
    stands(9, "waiting", { wait: waits("#4", [{ kind: "item-end", item: 4, raw: "#4" }]) });
    held.idsDown = true;

    // Nothing was read, so the row carries nothing read — which the console's words say as having read nothing, and
    // never as an item gone.
    expect((await readTodoItem(9))?.waitingOn).toBeUndefined();
  });

  test("are none where the agency answers no list at all, the orderer's own words still standing", async () => {
    stand([item(9), item(4)]);
    stands(9, "waiting", { wait: { named: "#4", reason: "until the release is cut" } });

    const row = await readTodoItem(9);

    expect(row?.waitingOn).toBeUndefined();
    expect(row?.place?.wait).toMatchObject({ named: "#4", reason: "until the release is cut" });
  });

  test("stand on the board's rows as on the item's own page, read once for the board rather than once per row", async () => {
    stand([item(9), item(6), item(4), item(3)]);
    stands(9, "waiting", { wait: waits("#4", [{ kind: "item-end", item: 4, raw: "#4" }]) });
    stands(6, "waiting", { wait: waits("#4, @coder-02", [{ kind: "item-end", item: 4, raw: "#4" }, { kind: "seat", seat: "coder-02", raw: "@coder-02" }]) });
    stands(3, "waiting");
    job.asked.length = 0;

    const board = await readTodoBoard();
    const named = (id: number) => board.queue.find((one) => one.id === id)?.waitingOn;

    expect(named(9)).toEqual([{ item: 4, title: "Item 4", state: "unread" }]);
    expect(named(6)).toEqual([{ item: 4, title: "Item 4", state: "unread" }]);
    // A row waiting on no item is handed back as it stands, with nothing read for it.
    expect(named(3)).toBeUndefined();
    // Two rows naming one item cost one read of that item, however many rows ask for it.
    expect(job.asked.filter((one) => one.path.includes("ids=4"))).toHaveLength(1);
  });

  test("are none on the board where a wait is a moment and a seat exactly as the agency answers them, and nothing is asked for them", async () => {
    stand([item(9), item(6)]);
    // The agency's own answer, word for word: each part holds only the keys of its form, so neither carries `item`.
    stands(9, "waiting", { wait: JSON.parse('{"named":"1700000000000","reason":null,"parts":[{"kind":"moment","at":1700000000000,"raw":"1700000000000","come":false}]}') });
    stands(6, "waiting", {
      wait: JSON.parse('{"named":"@coder-02, 1700000000000","reason":null,"parts":[{"kind":"seat","seat":"coder-02","raw":"@coder-02","come":false},{"kind":"moment","at":1700000000000,"raw":"1700000000000","come":false}]}')
    });
    job.asked.length = 0;
    held.asks = [];

    const board = await readTodoBoard();

    expect(board.queue.find((one) => one.id === 9)?.waitingOn).toBeUndefined();
    expect(board.queue.find((one) => one.id === 6)?.waitingOn).toBeUndefined();
    // No title is asked of the job service for an item no part names, and the agency is asked only of the board's own rows.
    expect(job.asked.some((one) => one.path.includes("ids="))).toBe(false);
    expect(held.asks.flat().every((id) => id === 9 || id === 6)).toBe(true);
  });
});

describe("what a row carries", () => {
  // An item says three things of itself and each travels with its row (bmo-job's docs/api.md, 「Its three
  // texts」). A row raised before the three were fields carries its brief and no goal, which is how a screen
  // tells the two apart.
  test("its conversation, its background and its goal, each line of the conversation with who said it when", async () => {
    stand([
      item(9, {
        brief: "",
        goal: "the dialog opens on what the item says of itself",
        background: "the console read one text before",
        conversation: [
          { messageId: 31, speakerName: "owner", at: 1_790_000_000_000, text: "show the three first" },
          { messageId: 32, speakerName: "agent-a", at: 1_790_000_020_000, text: "and the plan's bundles below" }
        ]
      })
    ]);

    const row = await readTodoItem(9);

    expect(row).toMatchObject({
      instruction: "",
      goal: "the dialog opens on what the item says of itself",
      background: "the console read one text before",
      conversation: [
        { who: "owner", at: 1_790_000_000, text: "show the three first" },
        { who: "agent-a", at: 1_790_000_020, text: "and the plan's bundles below" }
      ]
    });

    stand([item(9)]);

    expect(await readTodoItem(9)).toMatchObject({ instruction: "Do item 9", goal: null, background: null, conversation: [] });
  });

  test("its brief, its worker, the account of its work, its last words and its moments", async () => {
    stand([
      item(9, {
        brief: "rename the tooltip",
        assigneeName: "worker-b",
        approvals: [{ callerName: "owner", kind: "approval", at: 1_790_000_010_000 }],
        createdAt: 1_790_000_000_000,
        endedAt: 1_790_000_090_000
      })
    ]);
    held.notes.set(9, [{ id: 3, itemId: 9, actorName: "owner", text: "also this", createdAt: 1_790_000_000_000, labels: {} }]);
    held.reports.set(9, [
      { id: 1, itemId: 9, actorName: "worker-b", kind: "progress", body: "going", createdAt: 1_790_000_020_000, labels: {} },
      { id: 2, itemId: 9, actorName: "worker-b", kind: "final", body: "done as asked", createdAt: 1_790_000_080_000, labels: {} }
    ]);

    const row = await readTodoItem(9);

    expect(row).toMatchObject({
      id: 9,
      instruction: "rename the tooltip",
      worker: "worker-b",
      approved: true, awaitingApproval: false,
      note: "also this",
      reports: [
        { id: 2, kind: "final", body: "done as asked", actor: "worker-b", at: 1_790_000_080 },
        { id: 1, kind: "progress", body: "going", actor: "worker-b", at: 1_790_000_020 }
      ],
      createdAt: 1_790_000_000,
      doneAt: 1_790_000_090
    });

    held.notes.delete(9);
    held.reports.delete(9);
  });

  test("a hold's time and reason are the hold bmo-job keeps on the item, over any held report", async () => {
    held.reports.set(9, [{ id: 4, itemId: 9, actorName: "owner", kind: "held", body: "earlier hold", createdAt: 1_790_000_030_000, labels: {} }]);
    stand([item(9, { state: "held", hold: { reason: "waiting on the owner", callerName: "console", at: 1_790_000_060_000 } })]);
    expect(await readTodoItem(9)).toMatchObject({ heldAt: 1_790_000_060, heldReason: "waiting on the owner" });

    held.reports.delete(9);
  });

  test("an item's job notices switched off read with their reason and time, and null while they are on", async () => {
    stand([item(9, { noticesOff: { reason: "known, waiting on the owner", callerName: null, at: 1_790_000_070_000 } })]);
    expect(await readTodoItem(9)).toMatchObject({ noticesOff: { reason: "known, waiting on the owner", at: 1_790_000_070 } });

    stand([item(9)]);
    expect(await readTodoItem(9)).toMatchObject({ noticesOff: null });
  });

  test("a hold with none kept reads its time and reason only while it is held: a report outlives the hold it was written for", async () => {
    const report = { id: 4, itemId: 9, actorName: "owner", kind: "held", body: "not now", createdAt: 1_790_000_030_000, labels: {} };

    held.reports.set(9, [report]);
    stand([item(9, { state: "held" })]);
    expect(await readTodoItem(9)).toMatchObject({ status: "held", heldAt: 1_790_000_030, heldReason: "not now" });

    stand([item(9, { state: "open" })]);
    expect(await readTodoItem(9)).toMatchObject({ status: "open", heldAt: null, heldReason: null, heldKind: null });

    held.reports.delete(9);
  });

  test("a hold with none kept and no reason never shows an earlier hold's reason, and says when its label set it aside", async () => {
    held.reports.set(9, [{ id: 4, itemId: 9, actorName: "owner", kind: "held", body: "earlier hold", createdAt: 1_790_000_030_000, labels: {} }]);
    stand([item(9, { state: "held", labels: { "held-since": "1790000060000" } })]);
    expect(await readTodoItem(9)).toMatchObject({ heldAt: 1_790_000_060, heldReason: null });

    // A reason written for this hold is no older than the moment it was set aside.
    held.reports.set(9, [
      { id: 4, itemId: 9, actorName: "owner", kind: "held", body: "earlier hold", createdAt: 1_790_000_030_000, labels: {} },
      { id: 5, itemId: 9, actorName: "owner", kind: "held", body: "this hold", createdAt: 1_790_000_060_000, labels: {} }
    ]);
    expect(await readTodoItem(9)).toMatchObject({ heldAt: 1_790_000_060, heldReason: "this hold" });

    held.reports.delete(9);
  });

  test("an unassigned row names no worker, and an item nothing has run for carries no time", async () => {
    stand([item(9)]);

    expect(await readTodoItem(9)).toMatchObject({ worker: null, model: null, ranOn: null, seconds: null, spans: [] });
  });

  test("where its job's close stands, out of the agency's one answer, and nothing where it says none", async () => {
    stand([item(9, { state: "leased", leaseId: 4 }), item(10, { state: "leased", leaseId: 5 }), item(11, { state: "leased", leaseId: 6 }), item(12, {}), item(13)]);
    // A close under way, a commit merged and waiting for its batch deployment, a run already carrying one, and an
    // item the answer puts nowhere near a close: each reaches the row as the agency answered it.
    stands(9, "closing");
    stands(10, "awaiting-deploy", { commit: "0123abcd", waitingCommits: [{ repository: null, commit: "0123abcd" }] });
    stands(11, "deploying", { waitingCommits: [{ repository: null, commit: null }] });
    stands(12, "working", { commit: "0123abcd" });

    expect((await readTodoItem(9))?.place).toMatchObject({ state: "closing", waitingCommits: [] });
    expect((await readTodoItem(10))?.place).toMatchObject({ state: "awaiting-deploy", waitingCommits: [{ repository: null, commit: "0123abcd" }] });
    expect((await readTodoItem(11))?.place).toMatchObject({ state: "deploying", waitingCommits: [{ repository: null, commit: null }] });
    expect((await readTodoItem(12))?.place).toMatchObject({ state: "working", waitingCommits: [] });
    expect((await readTodoItem(13))?.place).toMatchObject({ state: "unread", waitingCommits: [] });
  });

  // A change whose work spans repositories waits on a commit of each, named in the order the change goes live.
  test("where its job's close stands, over every commit a change spanning repositories still waits on", async () => {
    stand([item(14, {}), item(15, { state: "leased", leaseId: 7 }), item(16, {})]);
    stands(14, "awaiting-deploy", {
      repository: "repo-a",
      commit: "aaa111",
      waitingCommits: [{ repository: "repo-a", commit: "aaa111" }, { repository: "repo-b", commit: "bbb222" }]
    });
    // One repository's close still under way while the other's commit is merged and waiting.
    stands(15, "closing", { repository: "repo-b", commit: "ddd444", waitingCommits: [{ repository: "repo-a", commit: "aaa111" }] });
    stands(16, "reviewing", { commit: "aaa111" });

    expect((await readTodoItem(14))?.place).toMatchObject({
      state: "awaiting-deploy",
      waitingCommits: [{ repository: "repo-a", commit: "aaa111" }, { repository: "repo-b", commit: "bbb222" }]
    });
    expect((await readTodoItem(15))?.place).toMatchObject({ state: "closing", waitingCommits: [{ repository: "repo-a", commit: "aaa111" }] });
    expect((await readTodoItem(16))?.place).toMatchObject({ state: "reviewing", waitingCommits: [] });
  });

  // Where an item stands is the agency's one answer for it (its `docs/api.md`, 「item states」): every code it gives
  // reaches the row unchanged, an answer that never came says so on every row with the list drawn all the same, and
  // a board holding more items than one call answers is asked for in pages of that many.
  const PLACES: [ItemPlaceState, string][] = [
    ["unread", "open"],
    ["dropped", "dropped"],
    ["merged", "merged"],
    ["reporting", "done"],
    ["done", "done"],
    ["stopping", "held"],
    ["held", "held"],
    ["awaiting-approval", "draft"],
    ["closing", "open"],
    ["awaiting-deploy", "open"],
    ["deploying", "open"],
    ["waiting-seat", "leased"],
    ["waiting-model", "leased"],
    ["starting", "leased"],
    ["reviewing", "leased"],
    ["checking-live", "leased"],
    ["working", "leased"],
    ["waiting", "open"]
  ];

  test("every place the agency answers reaches its row unchanged", async () => {
    const carrier = PLACES.findIndex(([code]) => code === "working") + 1;

    stand(
      PLACES.map(([code, state], at) =>
        item(at + 1, {
          state,
          ...(state === "merged" ? { mergedInto: carrier, endedAt: 1_790_000_030_000 } : {}),
          ...(state === "held" ? { hold: { reason: `held ${code}`, callerName: "bmo", at: 1_790_000_020_000 } } : {})
        })
      )
    );
    PLACES.forEach(([code], at) => {
      if (code === "working") stands(at + 1, code, { job: 900, stage: 2, stages: 3, liveStage: 3 });
      else if (code === "held") stands(at + 1, code, { heldBy: "bmo" });
      else if (code === "awaiting-deploy") stands(at + 1, code, { repository: "repo-a", commit: "aaa111", waitingCommits: [{ repository: "repo-a", commit: "aaa111" }] });
      else stands(at + 1, code);
    });

    const board = await readTodoBoard();
    const rows = new Map([...board.queue, ...board.pending, ...board.held, ...board.merged, ...board.dropped, ...board.done].map((row) => [row.id, row]));

    expect(rows.size).toBe(PLACES.length);

    // Each place was laid down beside the item standing at its number in the list, so every one of them is read
    // back on its own row.
    PLACES.forEach(([code], at) => expect(rows.get(at + 1)?.place?.state).toBe(code));

    const rowOf = (code: string) => rows.get(PLACES.findIndex(([one]) => one === code) + 1);

    expect(rowOf("working")?.place).toMatchObject({ item: 17, job: 900, stage: 2, stages: 3, liveStage: 3, waitingCommits: [] });
    expect(rowOf("held")?.place?.heldBy).toBe("bmo");
    // Every fact the close speaks of reaches the row as the agency answered it: the commits still waiting, and the
    // place that says whether a run carries one. Nothing of it is worn to another shape on the way.
    expect(rowOf("stopping")?.place).toMatchObject({ state: "stopping", waitingCommits: [] });
    expect(rowOf("closing")?.place?.waitingCommits).toEqual([]);
    expect(rowOf("awaiting-deploy")?.place?.waitingCommits).toEqual([{ repository: "repo-a", commit: "aaa111" }]);
    expect(rowOf("deploying")?.place?.waitingCommits).toEqual([]);
  });

  test("an agency that answers nothing leaves every row saying it read nothing, and the list is drawn all the same", async () => {
    stand([item(51, { state: "leased" }), item(52, { state: "open" })]);
    held.jobs = [{ id: 7, itemId: 51, state: "running", heldFor: null }];
    held.placesDown = true;

    const board = await readTodoBoard();

    expect(ids(board.queue)).toEqual([51, 52]);
    expect(board.queue.map((row) => row.place?.state)).toEqual(["unread", "unread"]);
    expect(board.queue[0]?.place?.waitingCommits).toEqual([]);
    // The board is read all the same, and its counts say nothing where the agency answered nothing: a job the console
    // was told of by another road never makes a row count as worked on.
    expect(board.standing).toMatchObject({ queue: 2, running: 0, deploy: 0 });

    const opened = await readTodoItem(51);

    expect(opened?.place).toMatchObject({ item: 51, state: "unread", job: null, waitingCommits: [], wait: null });
  });

  test("a board holding more items than one call answers is asked for in pages of that many", async () => {
    const beyond = 640;

    stand(Array.from({ length: beyond }, (_, at) => item(at + 1)));

    const board = await readTodoBoard();

    expect(held.asks.map((named) => named.length)).toEqual([500, beyond - 500]);
    expect(new Set(held.asks.flat()).size).toBe(beyond);
    expect(board.queue.length).toBe(beyond);
    // Every item of the board came back answered, and on its own row: the stand-in answers a place for each item a
    // call named, so an item the console never asked for would carry none.
    expect(board.queue.filter((row) => row.place?.item === row.id).length).toBe(beyond);
  });

  test("the words added to an item are its notes, oldest first", async () => {
    stand([item(9)]);
    held.notes.set(9, [{ id: 3, itemId: 9, actorName: "owner", text: "also this", createdAt: 1_790_000_000_000, labels: {} }]);

    expect(await readTodoNotes(9)).toMatchObject([{ id: 3, todoId: 9, author: "owner", text: "also this", addedAt: 1_790_000_000 }]);

    held.notes.delete(9);
  });

  test("numbers with no item behind them are left out, and the rest come in number order", async () => {
    stand([item(1), item(2)]);

    expect(ids(await readTodoItems([2, 99, 1, 2]))).toEqual([1, 2]);
    expect(await readTodoItem(99)).toBeNull();
  });
});

describe("the rows a reading asks the agency where they stand", () => {
  test("a store of finished work is asked about only as far as its page reaches", async () => {
    // Every item of this test stands above 9_000, so a call another reading left on the wire is never read as one of
    // this board's.
    stand([
      item(9_001, { state: "open" }),
      item(9_002, { state: "leased", leaseId: 2 }),
      item(9_003, { state: "draft", approvals: [] }),
      item(9_004, { state: "held", hold: { reason: "waiting on a card", callerName: "bmo", at: 1_790_000_020_000 }, labels: { "held-by-owner": "1790000020000" } }),
      // Merged into an item still open, so its own row is drawn as the merge's list, not as finished work.
      item(9_005, { state: "merged", mergedInto: 9_001, endedAt: 1_790_000_030_000 }),
      ...Array.from({ length: 1_000 }, (_, at) => item(at + 9_100, { state: "done", endedAt: 1_790_000_060_000 }))
    ]);
    // Where each of the five that has not ended stands, and where the newest of the finished ones stands. The three
    // newest are the page the panel draws, and the only finished rows anything asks about.
    [9_001, 9_002].forEach((id) => stands(id, "working", { job: 4_000 + id }));
    stands(9_003, "awaiting-approval");
    stands(9_004, "held", { heldBy: "bmo" });
    stands(9_005, "merged");
    stands(10_099, "awaiting-deploy", { repository: "repo-a", commit: "aaa111", waitingCommits: [{ repository: "repo-a", commit: "aaa111" }] });
    job.asked.length = 0;

    const board = await readTodoBoard({ limit: 3 });

    const asked = askedAbove(9_000);

    expect(asked.length).toBe(1);
    expect(asked[0]?.slice().sort((one, other) => one - other)).toEqual([9_001, 9_002, 9_003, 9_004, 9_005, 10_097, 10_098, 10_099]);
    expect(ids(board.done)).toEqual([10_099, 10_098, 10_097]);
    // The page's row still wears what the agency said of it, and every row the board draws was asked for.
    expect(board.done[0]?.place).toMatchObject({ state: "awaiting-deploy", waitingCommits: [{ repository: "repo-a", commit: "aaa111" }] });
    expect([...board.queue, ...board.pending, ...board.held, ...board.merged].map((row) => row.place?.state)).toEqual([
      "working",
      "working",
      "awaiting-approval",
      "held",
      "merged"
    ]);
    expect(board.standing).toMatchObject({ queue: 2, pending: 1, held: 1, merged: 1 });
    // Only the rows the response carries have their reports read: the held item and the finished ones on the page.
    expect(
      job.asked
        .filter((one) => one.path.endsWith("/reports") && Number(/^\/items\/(\d+)\//.exec(one.path)?.[1] ?? 0) > 9_000)
        .map((one) => one.path)
        .sort()
    ).toEqual([
      "/items/10097/reports",
      "/items/10098/reports",
      "/items/10099/reports",
      "/items/9004/reports"
    ]);
  });

  test("a finished item behind the page builds no row, so its own texts are never read", async () => {
    // A conversation that is no list would throw as soon as a row read it; only the item on the page carries one.
    const unreadable = null as never;

    stand([
      item(9_201, { state: "done", conversation: unreadable }),
      item(9_202, { state: "done", conversation: unreadable }),
      item(9_203, { state: "done" }),
      item(9_204, { state: "done" })
    ]);

    const board = await readTodoBoard({ limit: 2 });

    expect(ids(board.done)).toEqual([9_204, 9_203]);
    expect(board.doneTotal).toBe(4);
  });

  test("the pages of one ask go out together, not one after another", async () => {
    const askedFor = Array.from({ length: 1_200 }, (_, at) => at + 20_001);

    const gate = answersHeldUntilAllArrive(3, 20_000);

    const places = await readPlaces(askedFor);

    // Every page was on the wire before the gate let the first answer out: each of the three arrivals found nothing
    // answered yet. Pages may reach the stand-in in any order, so what is pinned is their sizes and their arrival, not
    // their sequence.
    expect(gate.order).toEqual([0, 0, 0]);
    expect(askedAbove(20_000).map((named) => named.length).sort((one, other) => other - one)).toEqual([500, 500, 200]);
    expect(places.size).toBe(1_200);
  });
});

describe("the reports a row carries on the board", () => {
  const reportsOf = (id: number) => job.asked.filter((one) => one.path === `/items/${id}/reports`).length;

  test("each finished item of the page and each held one carries every report's kind and order, its body left to the item's own read", async () => {
    stand([item(21, { state: "done", changedAt: 5 }), item(22, { state: "held", changedAt: 5 }), item(23, { state: "open" })]);
    held.reports.set(21, [
      { id: 7, itemId: 21, actorName: "worker", kind: "progress", body: "half", createdAt: 1_790_000_010_000, labels: {} },
      { id: 8, itemId: 21, actorName: "worker", kind: "final", body: "all done", createdAt: 1_790_000_020_000, labels: {} }
    ]);
    held.reports.set(22, [{ id: 9, itemId: 22, actorName: "owner", kind: "held", body: "wait", createdAt: 1_790_000_030_000, labels: {} }]);
    job.asked.length = 0;

    const board = await readTodoBoard();

    expect(board.done[0]!.reports.map((one) => [one.id, one.kind, one.body])).toEqual([[8, "final", ""], [7, "progress", ""]]);
    expect(board.held[0]!.reports.map((one) => [one.kind, one.body])).toEqual([["held", ""]]);
    expect(board.held[0]!.heldReason).toBe("wait");
    expect(reportsOf(23)).toBe(0);
  });

  test("a search keeps the instruction and report bodies it matched, and finds rows by them", async () => {
    stand([item(23_001, { brief: "the marker in the brief" }), item(23_002, { state: "held", changedAt: 23_002 })]);
    held.reports.set(23_002, [
      { id: 1, itemId: 23_002, actorName: "owner", kind: "held", body: "the marker in the report", createdAt: 1_790_000_030_000, labels: {} }
    ]);

    try {
      const board = await readTodoBoard({ query: "marker in the" });

      expect(ids(board.queue)).toEqual([23_001]);
      expect(board.queue[0]?.instruction).toBe("the marker in the brief");
      expect(ids(board.held)).toEqual([23_002]);
      expect(board.held[0]?.reports.map((one) => one.body)).toEqual(["the marker in the report"]);
    } finally {
      held.reports.delete(23_002);
    }
  });

  test("a list row leaves its long texts and report bodies out, keeping the reports' order and the unfinished note", async () => {
    const repeated = (marker: string) => `${marker} `.repeat(200);
    const conversation = repeated("conversation-marker");
    const brief = repeated("brief-marker");
    const goal = repeated("goal-marker");
    const background = repeated("background-marker");
    const progress = repeated("progress-report-marker");
    const closing = repeated("final-report-marker");

    stand([
      item(23_101, {
        state: "done",
        changedAt: 23_101,
        brief,
        goal,
        background,
        conversation: [{ messageId: 1, speakerName: "owner", at: 1_790_000_000_000, text: conversation }]
      })
    ]);
    held.reports.set(23_101, [
      { id: 1, itemId: 23_101, actorName: "worker", kind: "progress", body: progress, createdAt: 1_790_000_010_000, labels: {} },
      { id: 2, itemId: 23_101, actorName: "worker", kind: "final", body: closing, createdAt: 1_790_000_020_000, labels: {} },
      { id: 3, itemId: 23_101, actorName: "worker", kind: "held", body: "unfinished-marker", createdAt: 1_790_000_030_000, labels: { account: "unfinished" } }
    ]);

    try {
      const board = await readTodoBoard();
      const row = board.done[0]!;
      const json = JSON.stringify(board);

      expect(row.instruction).toBe("");
      expect(row.goal).toBeNull();
      expect(row.background).toBeNull();
      expect(row.conversation).toEqual([]);
      expect(row.reports.map((one) => [one.id, one.kind, one.body])).toEqual([[2, "final", ""], [1, "progress", ""]]);
      expect(row.unfinished).toBe("unfinished-marker");
      for (const marker of ["conversation-marker", "brief-marker", "goal-marker", "background-marker", "progress-report-marker", "final-report-marker"]) {
        expect(json).not.toContain(marker);
      }

      // A search carries the full texts so the panel can mark them, so the same board has more in it than the list.
      const searched = await readTodoBoard({ query: "Item 23101" });
      const full = JSON.stringify(searched);

      expect(searched.done[0]?.reports.map((one) => one.body)).toEqual([closing, progress]);
      expect(full).toContain("final-report-marker");
      expect(full.length).toBeGreaterThan(json.length);
    } finally {
      held.reports.delete(23_101);
    }
  });

  test("a board row read by number carries no long text or report body either", async () => {
    stand([
      item(23_201, {
        state: "done",
        changedAt: 23_201,
        brief: "board-row-brief-marker",
        conversation: [{ messageId: 1, speakerName: "owner", at: 1_790_000_000_000, text: "board-row-conversation-marker" }]
      })
    ]);
    held.reports.set(23_201, [
      { id: 1, itemId: 23_201, actorName: "worker", kind: "final", body: "board-row-report-marker", createdAt: 1_790_000_020_000, labels: {} }
    ]);

    try {
      const [row] = await readBoardRows([23_201]);

      expect(row?.item.instruction).toBe("");
      expect(row?.item.conversation).toEqual([]);
      expect(row?.item.reports.map((one) => [one.kind, one.body])).toEqual([["final", ""]]);
    } finally {
      held.reports.delete(23_201);
    }
  });

  test("a reading stands while the item is unchanged, and an item that changed is read again", async () => {
    stand([item(31, { state: "done", changedAt: 5 })]);
    held.reports.set(31, [{ id: 10, itemId: 31, actorName: "worker", kind: "final", body: "first", createdAt: 1_790_000_000_000, labels: {} }]);
    job.asked.length = 0;

    await readTodoBoard();
    await readTodoBoard();
    expect(reportsOf(31)).toBe(1);

    stand([item(31, { state: "done", changedAt: 6 })]);
    await readTodoBoard();
    expect(reportsOf(31)).toBe(2);

    held.reports.delete(31);
  });
});

describe("the reports and notes the board reads at once", () => {
  const readItems = (first: number, count: number, notes: boolean, reports: boolean) => {
    const ids = Array.from({ length: count }, (_, at) => first + at);

    for (const id of ids) {
      if (notes) held.notes.set(id, [{ id: id * 10, itemId: id, actorName: "owner", text: `note ${id}`, createdAt: 1_790_000_050_000, labels: { kind: "stop" } }]);
      if (reports) held.reports.set(id, [{ id: id * 10, itemId: id, actorName: "worker-a", kind: "final", body: `report ${id}`, createdAt: 1_790_000_020_000, labels: {} }]);
    }

    return () => {
      if (notes) ids.forEach((id) => held.notes.delete(id));
      if (reports) ids.forEach((id) => held.reports.delete(id));
    };
  };

  test("more than eight items' reports are read at once, and every report arrives", async () => {
    const total = 24;
    const first = 20_001;
    const clear = readItems(first, total, false, true);
    const numbered = Array.from({ length: total }, (_, at) => first + at);

    stand(numbered.map((id) => item(id, { state: "done", changedAt: id })));
    held.delays.reports = 25;

    try {
      const board = await readTodoBoard({ limit: total });

      expect(ids(board.done)).toEqual([...numbered].reverse());
      expect(board.done.flatMap((row) => row.reports.map((report) => report.id)).sort((one, other) => one - other)).toEqual(numbered.map((id) => id * 10).sort((one, other) => one - other));
      expect(board.done.flatMap((row) => row.reports.map((report) => report.body)).every((body) => body === "")).toBe(true);
      expect(held.mostInFlight.reports).toBeGreaterThan(8);
      expect(held.mostInFlight.reports).toBeLessThanOrEqual(total);
    } finally {
      clear();
    }
  });

  test("more than eight dropped items' notes are read at once, and every reason arrives", async () => {
    const total = 24;
    const first = 21_001;
    const clear = readItems(first, total, true, false);
    const numbered = Array.from({ length: total }, (_, at) => first + at);

    stand(numbered.map((id) => item(id, { state: "dropped", endedAt: 1_790_000_060_000, changedAt: id })));
    held.delays.notes = 25;

    try {
      const board = await readTodoBoard({ limit: total });

      expect(ids(board.dropped)).toEqual([...numbered].reverse());
      expect(board.dropped.map((row) => row.dropReason)).toEqual(numbered.map((id) => `note ${id}`).reverse());
      expect(held.mostInFlight.notes).toBeGreaterThan(8);
      expect(held.mostInFlight.notes).toBeLessThanOrEqual(total);
    } finally {
      clear();
    }
  });

  test("held items' stop notes are read more than eight at once, starting beside the reports", async () => {
    const total = 24;
    const first = 22_001;
    const clear = readItems(first, total, true, true);
    const numbered = Array.from({ length: total }, (_, at) => first + at);

    stand(numbered.map((id) => item(id, { state: "held", changedAt: id })));
    held.delays.reports = 40;
    held.delays.notes = 20;

    try {
      const board = await readTodoBoard({ limit: total });

      expect(ids(board.held)).toEqual(numbered);
      expect(board.held.every((row) => row.heldKind === "stop")).toBe(true);
      expect(held.mostInFlight.notes).toBeGreaterThan(8);
      expect(held.mostInFlight.reports).toBeGreaterThan(8);
      expect(held.notesWhileReports).toBeGreaterThan(0);
    } finally {
      clear();
    }
  });
});

describe("the board narrowed", () => {
  test("by a worker, an unassigned row being the built-in worker's, and co-work", async () => {
    stand([
      item(1, { assigneeName: "worker-b" }),
      item(2),
      item(3, { state: "done" }),
      item(4, { state: "done" })
    ]);

    expect(ids((await readTodoBoard({ conditions: { ...NO_CONDITIONS, worker: "worker-b" } })).queue)).toEqual([1]);
    expect(ids((await readTodoBoard({ conditions: { ...NO_CONDITIONS, worker: "worker" } })).queue)).toEqual([2]);
  });

  test("by an unfinished note still standing or resolved, over every finished item, the page and its total included", async () => {
    const at = 1_790_000_100_000;
    const report = (id: number, itemId: number, kind: string, actorName: string, createdAt: number, body = `${kind} ${id}`, labels: Record<string, string> = {}) =>
      ({ id, itemId, actorName, kind, body, createdAt, labels });
    const labelled = (id: number, itemId: number, createdAt: number) => report(id, itemId, "held", "worker-a", createdAt, `left by ${itemId}`, { account: "unfinished" });
    // The note a closing job wrote with its account before bmo-job labelled it, by the same writer in the same moment.
    const closed = (itemId: number, noteAt: number) => [report(itemId * 10, itemId, "held", "worker-a", noteAt, `left by ${itemId}`), report(itemId * 10 + 1, itemId, "final", "worker-a", noteAt + 400)];
    const resolvedAt = (seconds: number) => ({ unfinished_resolved_at: String(seconds), unfinished_resolution: "done in another item" });

    stand([
      item(61, { state: "done", changedAt: 61 }),
      item(62, { state: "done", changedAt: 62, labels: resolvedAt(1_790_000_200) }),
      // Carried over from the old board: the note in its label, resolved and not.
      item(63, { state: "done", changedAt: 63, labels: { unfinished: "left on the old board", ...resolvedAt(1_790_000_200) } }),
      item(64, { state: "done", changedAt: 64, labels: { unfinished: "left on the old board" } }),
      // A stop-here account its writer closed on a minute later, and a hold's reason with another's account after it.
      item(65, { state: "done", changedAt: 65 }),
      item(66, { state: "done", changedAt: 66 }),
      // Closed again with a new note after the earlier one was resolved.
      item(67, { state: "done", changedAt: 67, labels: resolvedAt(1_790_000_200) }),
      // A note on work its review has not taken yet: not finished, so it has left nothing.
      item(68, { state: "leased", changedAt: 68 }),
      // The label names the note with no account beside it, and before a later stop-here account and its close; a held
      // report with another label is no note however its account follows it.
      item(69, { state: "done", changedAt: 69 }),
      item(70, { state: "done", changedAt: 70 }),
      item(71, { state: "done", changedAt: 71 })
    ]);
    held.reports.set(61, closed(61, at));
    held.reports.set(62, closed(62, at));
    held.reports.set(65, [report(650, 65, "held", "worker-a", at), report(651, 65, "final", "worker-a", at + 60_000)]);
    held.reports.set(66, [report(660, 66, "held", "owner", at), report(661, 66, "final", "worker-a", at + 1_000)]);
    held.reports.set(67, closed(67, at + 200_000));
    held.reports.set(68, closed(68, at));
    held.reports.set(69, [labelled(690, 69, at)]);
    held.reports.set(70, [labelled(700, 70, at), report(701, 70, "held", "worker-a", at + 60_000), report(702, 70, "final", "worker-a", at + 120_000)]);
    held.reports.set(71, [report(710, 71, "held", "worker-a", at, "held 710", { lane: "todo" }), report(711, 71, "final", "worker-a", at + 400)]);

    const open = await readTodoBoard({ limit: 1, conditions: { ...NO_CONDITIONS, unfinished: "open" } });
    const resolved = await readTodoBoard({ conditions: { ...NO_CONDITIONS, unfinished: "resolved" } });

    expect(ids(open.done)).toEqual([70]);
    expect(open.doneTotal).toBe(5);
    expect(ids((await readTodoBoard({ limit: 10, conditions: { ...NO_CONDITIONS, unfinished: "open" } })).done)).toEqual([70, 69, 67, 64, 61]);
    expect([open.queue, open.pending, open.held, open.merged].flat()).toEqual([]);
    expect(ids(resolved.done)).toEqual([63, 62]);
    expect(resolved.doneTotal).toBe(2);

    const rows = new Map((await readTodoBoard({ limit: 10 })).done.map((row) => [row.id, row]));

    expect(rows.get(61)).toMatchObject({ unfinished: "left by 61", unfinishedResolvedAt: null, unfinishedResolution: null });
    expect(rows.get(62)).toMatchObject({ unfinished: "left by 62", unfinishedResolvedAt: 1_790_000_200, unfinishedResolution: "done in another item" });
    expect(rows.get(63)).toMatchObject({ unfinished: "left on the old board", unfinishedResolvedAt: 1_790_000_200 });
    expect(rows.get(65)!.unfinished).toBeNull();
    expect(rows.get(66)!.unfinished).toBeNull();
    expect(rows.get(69)!.unfinished).toBe("left by 69");
    expect(rows.get(70)!.unfinished).toBe("left by 70");
    expect(rows.get(71)!.unfinished).toBeNull();
    // The note's report stands as the note alone; a held report that is no note stands among the reports.
    expect(rows.get(61)!.reports.map((one) => one.kind)).toEqual(["final"]);
    expect(rows.get(65)!.reports.map((one) => one.kind)).toEqual(["final", "held"]);
    expect(rows.get(70)!.reports.map((one) => one.id)).toEqual([702, 701]);

    for (const id of [61, 62, 65, 66, 67, 68, 69, 70, 71]) held.reports.delete(id);
  });

  // An item waits on the owner's answer while one of its questions is put to a person and not yet settled, open or
  // stopped; one the supervisor holds, and one settled, is not his (docs/web.md, the TODO panel's section).
  test("by the items waiting on the owner's answer", async () => {
    stand([item(1), item(2), item(3), item(4), item(5)]);
    held.questions = [
      { id: 11, itemId: 1, addressee: "supervisor", state: "open" },
      { id: 12, itemId: 2, addressee: "person", state: "open" },
      { id: 13, itemId: 3, addressee: "person", state: "paused" },
      { id: 14, itemId: 4, addressee: "person", state: "answered" },
      { id: 15, itemId: null, addressee: "person", state: "open" }
    ];

    try {
      expect(ids((await readTodoBoard({ conditions: { ...NO_CONDITIONS, question: "awaiting" } })).queue)).toEqual([2, 3]);
      expect(ids((await readTodoBoard({ conditions: NO_CONDITIONS })).queue)).toEqual([1, 2, 3, 4, 5]);
    } finally {
      held.questions = [];
    }
  });

  test("the choices are read from every item and are not narrowed", async () => {
    stand([item(1, { assigneeName: "worker-b" }), item(2), item(3, { state: "done", requesterName: "agent-a" })]);

    const board = await readTodoBoard({ conditions: { ...NO_CONDITIONS, worker: "worker-b" } });

    expect(board.choices.workers.sort()).toEqual(["worker", "worker-b"]);
    expect(board.choices.requesters.sort()).toEqual(["agent-a", "owner"]);
  });

  test("by a search, over each item's title and brief", async () => {
    stand([item(1, { brief: "rename the tooltip" }), item(2), item(3, { state: "done", title: "the console tooltip" }), item(4, { state: "done" })]);

    const board = await readTodoBoard({ query: "tooltip" });

    expect(ids(board.queue)).toEqual([1]);
    expect(ids(board.done)).toEqual([3]);
    expect(board.doneTotal).toBe(1);
  });

  // A word read on a row is searchable (docs/web.md, the TODO panel's section): the note the orderer left, which
  // the row says on its face as the item's waiting reason, is reached by the search the way the row reads it.
  test("by a search, over the note the row says on its face", async () => {
    stand([item(1), item(2)]);
    stands(1, "waiting", { wait: { named: null, reason: "the door is fixed before the release is cut" } });
    stands(2, "waiting", { waitReason: "close-wait" });

    const board = await readTodoBoard({ query: "the door is fixed" });

    expect(ids(board.queue)).toEqual([1]);
  });
});

// The notes the raising form offers beside the one being viewed: every finished item's note still standing, newest
// first, with its numbered strands; one resolved, one an unfinished item has not left yet, and an item that left none
// are not among them (docs/web.md, the TODO panel's section).
describe("the notes still standing", () => {
  test("every finished item's open note, newest first, with its numbered strands", async () => {
    const note = (id: number, itemId: number, body: string) =>
      ({ id, itemId, actorName: "worker-a", kind: "held", body, createdAt: 1_790_000_100_000, labels: { account: "unfinished" } });

    stand([
      item(81, { state: "done", changedAt: 81 }),
      item(82, { state: "done", changedAt: 82, labels: { unfinished: "left on the old board" } }),
      item(83, { state: "done", changedAt: 83, labels: { unfinished_resolved_at: "1790000200", unfinished_resolution: "done elsewhere" } }),
      item(84, { state: "leased", changedAt: 84 }),
      item(85, { state: "done", changedAt: 85 })
    ]);
    held.reports.set(81, [note(810, 81, "Two things are left:\n\n1. the tooltip\n   on hover\n2. the menu")]);
    held.reports.set(83, [note(830, 83, "settled already")]);
    held.reports.set(84, [note(840, 84, "not taken by its review yet")]);

    try {
      expect(await readStandingNotes()).toEqual([
        { id: 82, title: "Item 82", strands: [] },
        { id: 81, title: "Item 81", strands: [{ number: 1, text: "the tooltip" }, { number: 2, text: "the menu" }] }
      ]);
    } finally {
      for (const id of [81, 83, 84]) held.reports.delete(id);
    }
  });
});

describe("the queues' pause and hold", () => {
  test("the owner's pause and a deployment's hold ride on the board", async () => {
    stand([item(1)]);
    held.queues = [{ name: "default", state: "paused", holds: [{ actorName: "deploy", reason: "a job", until: 20_000 }], leasedCount: 0, openCount: 0, changedAt: 0 }];

    const board = await readTodoBoard();

    held.queues = [{ name: "default", state: "open", holds: [], leasedCount: 0, openCount: 0, changedAt: 0 }];
    expect(board.paused).toBe(true);
    expect(board.deployHold).toEqual({ since: 0, until: 20, commits: [], breaks: null, waitingOn: ["a job"], waitingFor: null, passing: [] });
    expect((await readTodoBoard()).deployHold).toBeNull();
  });
});

describe("what a caller asks for", () => {
  test("whitespace alone is no search, and a search is cut to its limit", () => {
    expect(searchedFor("   ")).toBeNull();
    expect(searchedFor(undefined)).toBeNull();
    expect(searchedFor(" tip ")).toBe("tip");
    expect(searchedFor("x".repeat(500))?.length).toBe(200);
  });

  test("how many finished items to read, within the most there is", () => {
    expect(doneLimit("40")).toBe(40);
    expect(doneLimit("0")).toBe(20);
    expect(doneLimit("nonsense")).toBe(20);
    expect(doneLimit("100000")).toBe(500);
  });
});
