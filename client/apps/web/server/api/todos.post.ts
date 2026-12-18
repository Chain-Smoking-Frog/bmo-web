import {
  APPEND_LIMIT,
  HOLD_REASON_LIMIT,
  HOLD_REASON_NEEDED,
  isAgentName,
  MODEL_LABEL_LIMIT,
  NOTE_LIMIT,
  NOTHING_TO_RAISE,
  NOTICES_REASON_LIMIT,
  NOTICES_REASON_NEEDED,
  RAISE_LIMIT,
  RAISE_TITLE_LIMIT,
  RESOLUTION_LIMIT,
  STOP_REASON_LIMIT,
  STOP_REASON_NEEDED,
  UNFINISHED_NOT_OPEN
} from "#shared/config";
import { FROM_TODO_LABEL, fromTodoLabel, noteStrands } from "#shared/raised-from";
import { wording } from "#shared/wording";
import { canResolve } from "../../app/domain/todos";
import {
  isAssignedModel,
  isRoleName,
  labelsNamingAgent,
  labelsNamingModel,
  requireCandidateOfLabels,
  requireModelCandidate
} from "../utils/todo-assignment";
import { HELD_BY_OWNER_LABEL } from "../utils/todo-hold";

import type { components, Item } from "bmo-job-client";
import type { RaisedSource } from "#shared/raised-from";
import type { TodoAction, TodoActionResult } from "#shared/types";

interface TodoBody {
  action?: unknown;
  id?: unknown;
  direction?: unknown;
  order?: unknown;
  among?: unknown;
  note?: unknown;
  noteId?: unknown;
  why?: unknown;
  title?: unknown;
  goal?: unknown;
  background?: unknown;
  text?: unknown;
  sources?: unknown;
  strands?: unknown;
  worker?: unknown;
  model?: unknown;
  role?: unknown;
  agent?: unknown;
}

const ACTIONS: readonly TodoAction[] = [
  "approve",
  "move",
  "top",
  "bottom",
  "drop",
  "reorder",
  "resolve",
  "raise",
  "append",
  "unappend",
  "hold",
  "stop",
  "release",
  "notices_off",
  "notices_on",
  "checked",
  "worker",
  "model",
  "agent"
];

// The label an item keeps its waiting reason under, and the code this console keeps on it when it takes an item
// off its hold: the agency answers the reason as the `waitReason` of an item in the queue with no job of it under
// way, so the row is never left without one (the agency's `docs/api.md`, 「item states」).
const WAIT_REASON_LABEL = "wait-reason";
const HOLD_RELEASED = "hold-released";

// Changing one row of the TODO. The table is bmo-job's to write, so the console asks and
// bmo-job writes; a bmo-job that is not there changes nothing. Filing from nothing is not among the
// verbs — an item carries the exchange it came from, and that happens in a chat — but raising
// one out of a unfinished note is, because there the exchange is the notes themselves and the goal he
// writes for the row, and the rows raised from a note, once done, are what resolves it on its own. Adding words to a
// row that already stands is here for the same reason the raising is: what he thinks of an hour into the
// work is said at the screen he is watching it from, and the only other way to say it is a shell.
export default defineEventHandler(async (event): Promise<TodoActionResult> => {
  // Who is signed in goes to bmo-job where a change carries a name of its own: the words added, a stop's reason, an
  // item raised. Every call names the signed-in person besides (`job()`), so an approval is that person's.
  const signed = await signedInUser(event);

  const body = await readBody<TodoBody>(event);
  const action = body?.action;
  const id = body?.id;

  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) {
    throw fail(400, wording("todo.error.bad_action"));
  }

  if (typeof id !== "number" || !Number.isInteger(id)) {
    throw fail(400, wording("todo.error.bad_item_id"));
  }

  const direction = body?.direction;

  if (action === "move" && direction !== "up" && direction !== "down") {
    throw fail(400, wording("todo.error.bad_direction"));
  }

  const order = body?.order;

  // Dragging saves the whole queue, so the order is the request: a list of item numbers, and
  // whether it is still bmo-job's own queue is bmo-job's to say.
  if (action === "reorder" && !isOrder(order)) {
    throw fail(400, wording("todo.error.bad_order"));
  }

  // An order of part of a queue, whose lines trade the places they hold among themselves.
  const among = body?.among;

  if (action === "reorder" && among !== undefined && typeof among !== "boolean") {
    throw fail(400, wording("todo.error.bad_order"));
  }

  const note = body?.note;

  if (note !== undefined && (typeof note !== "string" || note.length > NOTE_LIMIT)) {
    throw fail(400, wording("todo.error.bad_note"));
  }

  const title = body?.title;
  const goal = body?.goal;
  const background = body?.background;
  const sources = body?.sources;
  const strands = body?.strands;

  // A row raised out of a unfinished note needs a name and what its work is to reach. Neither is guessed at from
  // the note, and what stands around the work is written only where he says it himself.
  if (action === "raise") {
    if (typeof title !== "string" || title.trim() === "" || title.length > RAISE_TITLE_LIMIT) {
      throw fail(400, wording("todo.error.raise_title_empty"));
    }

    if (typeof goal !== "string" || goal.trim() === "" || goal.length > RAISE_LIMIT) {
      throw fail(400, wording("todo.error.raise_goal_empty"));
    }

    // A background left out or left blank is none: an item carries no background rather than an empty one.
    if (background !== undefined && background !== null && background !== "" && (typeof background !== "string" || background.length > RAISE_LIMIT)) {
      throw fail(400, wording("todo.error.raise_background_too_long", { n: RAISE_LIMIT }));
    }

    // The other notes he named beside the one he is standing on, each by one of its numbered strands or whole. Whether
    // each left a note, and numbers that strand, is read as the row is raised; what is checked here is the shape.
    if (sources !== undefined && !isSourceList(sources)) {
      throw fail(400, wording("todo.error.bad_source_ids"));
    }

    // The numbered strands of the note he stands on that the row takes up; none takes it up whole.
    if (strands !== undefined && (!isOrder(strands) || strands.some((strand) => strand <= 0))) {
      throw fail(400, wording("todo.error.bad_strands"));
    }
  }

  const text = body?.text;

  // Words added to an item that already stands. There is nothing to add where nothing was
  // typed, and what is added is the next condition of the work rather than a document of its
  // own, so both ends are held here rather than reaching bmo-job.
  if (action === "append" && (typeof text !== "string" || text.trim() === "" || text.length > APPEND_LIMIT)) {
    throw fail(400, wording("todo.error.note_empty"));
  }

  const noteId = body?.noteId;

  // Which of the appended words are being taken back. There is no last one and no implied one: the
  // press is on a particular lot of words, so the number comes with it.
  if (action === "unappend" && (typeof noteId !== "number" || !Number.isInteger(noteId))) {
    throw fail(400, wording("todo.error.note_pick"));
  }

  const why = body?.why;

  // What makes a unfinished note no longer outstanding is the whole of what resolving writes, so a resolving
  // with nothing to say is refused here rather than reaching bmo-job.
  if (action === "resolve" && (typeof why !== "string" || why.trim() === "" || why.length > RESOLUTION_LIMIT)) {
    throw fail(400, wording("todo.error.resolve_reason_empty"));
  }

  // A stop cuts work in flight, so its reason is the one thing the item carries until it is taken
  // up again, and a stop with nothing to say is refused here rather than reaching bmo-job.
  if (action === "stop" && (typeof why !== "string" || why.trim() === "" || why.length > STOP_REASON_LIMIT)) {
    throw fail(400, wording(STOP_REASON_NEEDED));
  }

  // A hold carries its reason, as bmo-job requires, so a hold with none is refused here rather than reaching bmo-job;
  // so is a switch-off of the item's job notices, whose reason is what the item carries while they are off.
  if (action === "hold") requireReason(why, HOLD_REASON_LIMIT, HOLD_REASON_NEEDED, "todo.error.hold_reason_too_long");
  if (action === "notices_off") {
    requireReason(why, NOTICES_REASON_LIMIT, NOTICES_REASON_NEEDED, "todo.error.notices_reason_too_long");
  }

  const worker = body?.worker;

  // Which worker is to do it. Null takes the assignment off; a name is a name, and whether that
  // worker exists is bmo-job's to say, since the list of them is the archive's.
  if (action === "worker" && worker !== null && !isAgentName(worker)) {
    throw fail(400, wording("todo.error.bad_worker"));
  }

  const model = body?.model;
  const role = body?.role;

  // A model and the role whose agents run it, the launch seating the job on whichever of them is free. Whether the
  // role holds an agent on that model is checked against the agency's listing before anything is written.
  if (action === "model" && !isAssignedModel(model)) {
    throw fail(400, wording("todo.error.bad_model"));
  }

  if (action === "model" && !isRoleName(role)) {
    throw fail(400, wording("todo.error.bad_role"));
  }

  const agent = body?.agent;

  // The agent its jobs go out on: `auto`, or an agent's name as the agency registers it. Whether the agency registers
  // it is the agency's to say as a job of the item is launched.
  if (action === "agent" && !isAgentLabel(agent)) {
    throw fail(400, wording("todo.error.bad_agent"));
  }

  // Each verb is one write on the item, its notes or its queue, as bmo-job's fixed API takes it.
  switch (action) {
    case "approve":
      // An item naming a model no agent of its role runs is not approved (docs/web.md, the TODO panel's section).
      await requireCandidateOfLabels((await readItem(id)).labels);
      // Who approves is the person the call acts for, never a field of the change.
      await patchItem(id, { approval: {} });
      break;
    case "drop":
      await patchItem(id, { state: "dropped" });
      break;
    case "hold":
      await holdItem(id, (why as string).trim());
      break;
    case "release":
      await releaseItem(id);
      break;
    case "notices_off":
      await patchItem(id, { noticesOff: { reason: (why as string).trim() } });
      break;
    case "notices_on":
      await patchItem(id, { noticesOff: null });
      break;
    case "checked":
      await clearOwnerChecks([id]);
      break;
    case "resolve":
      await resolveUnfinished(id, (why as string).trim());
      break;
    case "worker":
      await patchItem(id, { assigneeName: worker === null ? null : String(worker) });
      break;
    case "model":
      await requireModelCandidate(role as string, model as string);
      await patchItem(id, { labels: labelsNamingModel((await readItem(id)).labels, model as string, role as string) });
      break;
    case "agent":
      await patchItem(id, { labels: labelsNamingAgent((await readItem(id)).labels, agent as string) });
      break;
    case "append":
      await jobCall(job().POST("/items/{itemId}/notes", {
        params: { path: { itemId: id } },
        body: { text: text as string, actorName: signed.name }
      }));
      break;
    case "unappend":
      await jobCall(job().DELETE("/items/{itemId}/notes/{noteId}", {
        params: { path: { itemId: id, noteId: noteId as number } }
      }));
      break;
    case "stop":
      await jobCall(job().POST("/items/{itemId}/notes", {
        params: { path: { itemId: id } },
        body: { text: why as string, actorName: signed.name, labels: { kind: "stop" } }
      }));
      await holdItem(id, (why as string).trim());

      return { ok: true, stopped: 1 };
    case "raise": {
      const picked = raisedFrom(id, (strands ?? []) as number[], (sources ?? []) as RaisedSource[]);
      // The row waits in the queue of the item it is raised from, read once the notes stand, so a raise refused for its
      // notes leaves no read of it out on bmo-job.
      const notes = await notesRaisedFrom(id, picked);
      const queue = { name: (await readItem(id)).queueName };

      const raised = await jobCall(job().POST("/items", {
        body: {
          title: title as string,
          goal: (goal as string).trim(),
          // A background left blank is none, so the row carries no background rather than an empty one.
          background: typeof background === "string" && background.trim() !== "" ? background.trim() : null,
          // The row was asked out of these notes, so their words go with it as the words it was asked in.
          conversation: conversationOf(notes),
          queueName: queue.name,
          requesterName: signed.name,
          raisedBy: id,
          labels: { [FROM_TODO_LABEL]: fromTodoLabel(picked) }
        }
      }));

      return { ok: true, raised: raised.id };
    }
    case "move":
    case "top":
    case "bottom":
    case "reorder":
      await reposition(action, id, direction, order, among === true);
      break;
    default:
      throw fail(400, wording("todo.error.bad_action"));
  }

  return { ok: true };
});

// Setting an item aside: the state and its reason in one change, which bmo-job keeps as the item's hold and writes as its
// held report itself, then the mark that the owner ordered it, valued with the moment of that hold so a hold any other
// takes after it is never read as the owner's by a mark left from this one (docs/web.md, the TODO panel's section).
async function holdItem(id: number, reason: string): Promise<void> {
  const held = await patchItem(id, { state: "held", reason });

  if (held.hold === null) return;

  await patchItem(id, { labels: { ...held.labels, [HELD_BY_OWNER_LABEL]: String(held.hold.at) } });
}

// Taking an item off its hold and back to the queue: the item goes open again, and the reason it waits is kept on
// it under the agency's `wait-reason` label in the same change, so the row is never left in the queue without one
// (the agency's `docs/api.md`, 「item states」). The owner's mark of the hold goes with it; every other label stands as
// it stands.
async function releaseItem(id: number): Promise<void> {
  const labels = Object.fromEntries(Object.entries((await readItem(id)).labels).filter(([name]) => name !== HELD_BY_OWNER_LABEL));

  await patchItem(id, { state: "open", labels: { ...labels, [WAIT_REASON_LABEL]: HOLD_RELEASED } });
}

// Resolving a finished item's unfinished note: the moment and the line saying why written into the item's labels in
// one change, every other label kept. An item that left no note, or whose note stands resolved already, is refused,
// so nothing is written over (docs/web.md, the TODO panel's section).
async function resolveUnfinished(id: number, why: string): Promise<void> {
  const row = await readTodoItem(id);

  if (row === null || !canResolve(row)) throw fail(409, wording(UNFINISHED_NOT_OPEN));

  await patchItem(id, { labels: labelsResolving((await readItem(id)).labels, why, Date.now()) });
}

// The notes a raised row takes up, as bmo-job's `job add --from-item` names them: the strands picked of the note he
// stands on, or that note whole where none is picked, then every other note he named, by its strand or whole
// (docs/web.md, the TODO panel's section).
function raisedFrom(id: number, strands: readonly number[], sources: readonly RaisedSource[]): RaisedSource[] {
  const standing = strands.length === 0 ? [{ item: id, strand: null }] : strands.map((strand) => ({ item: id, strand }));

  return [...standing, ...sources.filter((source) => source.item !== id)];
}

// One note a raised row takes up: the item it was written on, its words whole, who wrote them and when. Where the
// note was read from an item's label rather than a report it names no writer and carries no moment of its own.
interface RaisedNote {
  item: number;
  text: string;
  saidBy: string | null;
  at: number | null;
}

// The notes a raised row takes up, each read from its item's reports as the board reads them, never from the form, in
// the order the sources are named. The note he stands on that left none has nothing to raise from; another named that
// left none is no source, and a strand its note does not number is none of it (docs/web.md, the TODO panel's
// section). The reads go one after another, so a refusal answers only once no read it started is still out on
// bmo-job.
async function notesRaisedFrom(id: number, sources: readonly RaisedSource[]): Promise<RaisedNote[]> {
  const notes: RaisedNote[] = [];

  for (const item of new Set(sources.map((source) => source.item))) {
    const note = unfinishedNoteOf(await readItem(item), await reportsOfItem(item));

    if (note === null) {
      throw fail(409, item === id ? wording(NOTHING_TO_RAISE) : wording("todo.error.source_without_note", { id: item }));
    }

    const numbered = new Set(noteStrands(note.text).map((strand) => strand.number));

    if (sources.some((source) => source.item === item && source.strand !== null && !numbered.has(source.strand))) {
      throw fail(400, wording("todo.error.bad_strands"));
    }

    notes.push({ item, text: note.text, saidBy: note.writtenBy, at: note.writtenAt });
  }

  return notes;
}

// The words a raised row was asked out of, one line per note it takes up: its words whole, the name its report was
// written under and the moment it was written. Where no report named a writer the line names the item the note was
// read from, and where no report wrote a moment the write's own moment stands (docs/web.md, the TODO panel's
// section).
function conversationOf(notes: readonly RaisedNote[]): ConversationPiece[] {
  return notes.map((note) => ({ speakerName: note.saidBy ?? `#${note.item}`, at: note.at, text: note.text }));
}

// A reason a verb cannot go without: words, within its bound.
function requireReason(why: unknown, limit: number, needed: string, tooLong: string): void {
  if (typeof why !== "string" || why.trim() === "") throw fail(400, wording(needed));
  if (why.length > limit) throw fail(400, wording(tooLong, { n: limit }));
}

// One change of an item as bmo-job's PATCH takes it, and one line of a raised row's conversation as its POST takes it.
type ItemChange = components["schemas"]["ItemChange"];
type ConversationPiece = components["schemas"]["ConversationPiece"];

async function patchItem(id: number, change: ItemChange): Promise<Item> {
  try {
    return await jobCall(job().PATCH("/items/{itemId}", {
      params: { path: { itemId: id } },
      body: change
    }));
  } catch (error) {
    throw await frozenByJob(id, error);
  }
}

// bmo-job refuses a change of what a running job's lease holds fixed, `item-frozen` (its docs/api.md, 「While leased」);
// the refusal is said with the job under way and the agent it runs on, as the agency says them, and stays bmo-job's
// own where the agency names no such job (docs/web.md, the TODO panel's section).
async function frozenByJob(id: number, error: unknown): Promise<unknown> {
  if ((error as { data?: { code?: unknown } }).data?.code !== "item-frozen") return error;

  const live = await jobUnderWayFor(id);

  if (live === null || live.agent === null) return error;

  return fail(409, wording("todo.error.job_runs_on", { job: live.job, agent: live.agent }));
}

// Where a row stands among its queue's others: a step, the head, the foot, or the order the drag leaves, of the whole
// queue or among some of its lines.
async function reposition(action: "move" | "top" | "bottom" | "reorder", id: number, direction: unknown, order: unknown, among: boolean): Promise<void> {
  const items = await readTodoBoardItems();
  const moved = items.find((item) => item.id === id);

  if (action === "reorder") {
    const byId = new Map(items.map((item) => [item.id, item]));
    // Part of a queue is written over the places its lines hold, so no other line moves.
    const ids = among ? (order as number[]).filter((itemId) => byId.has(itemId)) : (order as number[]);
    const places = among ? placesHeld(ids.map((itemId) => byId.get(itemId)!)) : ids.map((_, place) => place);
    const at = ids.indexOf(id);
    // The queue orders by priority before place, so the line set down takes the priority of the line it now stands
    // over, or of the one it stands under where it lands last, and the order's own places settle the rest.
    const beside = byId.get(ids[at + 1] ?? ids[at - 1] ?? id);
    // Every patch is waited out before a refusal among them is answered, so none is still out on bmo-job.
    const patched = await Promise.allSettled(ids.map(async (itemId, index) => {
      const item = byId.get(itemId);
      const place = places[index]!;
      const priority = itemId === id && beside !== undefined ? beside.priority : item?.priority;

      if (item?.position !== place || item.priority !== priority) await patchItem(itemId, priority === item?.priority ? { position: place } : { priority, position: place });
    }));
    const refused = patched.find((one) => one.status === "rejected");

    if (refused !== undefined) throw refused.reason;

    return;
  }

  if (moved === undefined) return;

  // The lines the move is among: the moved item's own queue, not yet ended, in the order its free seats read it.
  const queue = items.filter((item) => item.queueName === moved.queueName && !ENDED.has(item.state)).sort(byQueueOrder);
  const others = queue.filter((item) => item.id !== id);
  const place = queue.findIndex((item) => item.id === id);

  if (others.length === 0) return;

  const next = (() => {
    if (action === "top") {
      return { priority: Math.min(...others.map((item) => item.priority)), position: Math.min(...others.map((item) => item.position)) - 1 };
    }

    if (action === "bottom") {
      return { priority: Math.max(...others.map((item) => item.priority)), position: Math.max(...others.map((item) => item.position)) + 1 };
    }

    // One line up or down passes the line next to it, taking its priority and the place on its far side.
    const neighbour = queue[place + (direction === "up" ? -1 : 1)];

    return neighbour === undefined ? null : { priority: neighbour.priority, position: neighbour.position + (direction === "up" ? -1 : 1) };
  })();

  if (next === null || (next.priority === moved.priority && next.position === moved.position)) return;

  await patchItem(id, next.priority === moved.priority ? { position: next.position } : next);
}

// The places some lines hold, lowest first and each past the one before, so that lines written over them in a new
// order stand in that order where two of them shared a place.
function placesHeld(items: readonly Item[]): number[] {
  const places = items.map((item) => item.position).sort((one, other) => one - other);

  places.forEach((place, index) => {
    if (index > 0 && place <= places[index - 1]!) places[index] = places[index - 1]! + 1;
  });

  return places;
}

// The states an item has ended in, which stand in no queue's order.
const ENDED = new Set(["done", "dropped", "merged"]);

// The queue's own order, as bmo-job lists it and the agency's free seats ask for work in it: the lower priority
// first (a negative one included), then the lower position, then the lower number (bmo-job's docs/api.md, 「Its place in a queue」).
function byQueueOrder(left: Item, right: Item): number {
  return left.priority - right.priority || left.position - right.position || left.id - right.id;
}

// Every item not yet ended, as the queue orders it, every page of them, read for the places a move changes. The items
// that ended outnumber them by far, so a list unfiltered by state fills its first pages with ended items alone.
async function readTodoBoardItems(): Promise<Item[]> {
  const items: Item[] = [];
  let after: number | undefined;

  for (;;) {
    const page = await jobCall(job().GET("/items", { params: { query: { state: UNENDED, limit: 500, after } } }));

    items.push(...page.items);

    const last = page.items.at(-1);

    if (!page.more || last === undefined) return items;

    after = last.id;
  }
}

// The states of an item not yet ended, the ones a queue's order holds.
const UNENDED = "draft,open,leased,held";

// The item as bmo-job holds it. bmo-job replaces an item's labels whole, so an assignment is written over the labels
// read here, every other label kept as it stood (docs/web.md, the TODO panel's agent chooser).
async function readItem(id: number): Promise<Item> {
  return await jobCall(job().GET("/items/{itemId}", { params: { path: { itemId: id } } }));
}

function isAgentLabel(value: unknown): value is string {
  return typeof value === "string" && value.length <= MODEL_LABEL_LIMIT && (value === "auto" || /^[a-z][a-z0-9-]*$/.test(value));
}

function isSourceList(value: unknown): value is RaisedSource[] {
  const counted = (entry: unknown) => typeof entry === "number" && Number.isInteger(entry) && entry > 0;

  return Array.isArray(value) && value.every((entry: unknown) => {
    const source = entry as Partial<RaisedSource> | null;

    return typeof source === "object" && source !== null && counted(source.item) && (source.strand === null || counted(source.strand));
  });
}

function isOrder(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "number" && Number.isInteger(entry));
}
