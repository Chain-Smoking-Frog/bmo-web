import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { fail } from "./fail";
import { ownRoom } from "./owner";
import { ownerHeaders } from "./owner-key";
import { unitAt, unitHeaders } from "./units";

import type { SignedIn } from "./accounts";
import type { BackgroundSource } from "./room-background";
import type { BackgroundCall, BackgroundStopped } from "#shared/types";
import { roadFetch } from "./road";

// The tool host's console face (bmo-pocket's `docs/api.md`, 「The console face」), asked under its console token for the
// reader who keeps the room's list, with the reader's owner headers: their user in `Owner-Key` and their own role as
// the relation check answers it in `Owner-Role`. The face answers the asynchronous calls it keeps running, which the
// room screen's list of what is under way shows, and the cancel of one (docs/web.md, the room screen's list of what is
// under way). Which calls a member may see and cancel is the tool host's to judge by the key.

// The tool whose calls are the agents' reminders and watches; any other tool's call stands by its own name.
const WAIT_TOOL = "bmo/wait";

/** The calls the tool host keeps running, as its console face answers them; null where it cannot be read. */
export async function runningCalls(reader: SignedIn): Promise<unknown[] | null> {
  const unit = unitAt("POCKET");

  if (unit === null) return null;

  try {
    const answered = await roadFetch(`${unit.address}/uses?state=running`, {
      headers: { ...unitHeaders(unit), ...ownerHeaders(reader) }
    });

    if (!answered.ok) return null;

    const page: unknown = await answered.json();
    const items: unknown = typeof page === "object" && page !== null ? Reflect.get(page, "items") : null;

    return Array.isArray(items) ? items : [];
  } catch {
    return null;
  }
}

// A field of a kept call read as a string, a number or nothing.
function field(call: object, name: string): unknown {
  return Reflect.get(call, name);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** One kept call as the list shows it, where its wake is for this room: what it is, its note, how often a watch
 * checks, the moment a reminder waits for, the agent it wakes and when it started. A call naming no room wakes in
 * the owner's private chat, so it stands there; any other call is left out. */
export function backgroundCall(call: unknown, room: number, ownersChat: number | null): BackgroundCall | null {
  if (typeof call !== "object" || call === null) return null;

  const named: unknown = field(call, "room");
  const wakesHere = typeof named === "number" ? named === room : ownersChat !== null && room === ownersChat;

  if (!wakesHere) return null;

  const id = text(field(call, "id"));
  const tool = text(field(call, "tool"));
  const startedAt = number(field(call, "startedAt"));

  if (id === null || tool === null || startedAt === null) return null;

  const asked: unknown = field(call, "arguments");
  const argument = (name: string): unknown => (typeof asked === "object" && asked !== null ? Reflect.get(asked, name) : undefined);
  const waits = tool === WAIT_TOOL;
  const watches = waits && text(argument("check")) !== null;
  const seconds = number(argument("seconds"));
  const moment = text(argument("until"));
  const until = !waits || watches ? null : seconds !== null ? startedAt + seconds * 1000 : moment === null ? null : Date.parse(moment);

  return {
    id,
    kind: watches ? "watch" : waits ? "reminder" : "call",
    tool,
    note: text(argument("note")),
    everySeconds: watches ? (number(argument("every")) ?? 60) : null,
    until: until === null || Number.isNaN(until) ? null : until,
    agent: text(field(call, "agent")),
    startedAt,
    status: "running",
    stop: "alone",
    output: false,
    item: null,
    waiting: null
  };
}

/** Cancels one running call on the console face, the agent that set it woken with the cancel as with any end: the
 * call in what ended, or nothing where it had already ended. Only the tool host's `not-found` says it holds no such call;
 * any other refusal, a route it does not serve among them, is a stop that failed. */
export async function cancelCall(call: BackgroundCall, reason: string, reader: SignedIn): Promise<BackgroundStopped> {
  const unit = unitAt("POCKET");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  const answered = await roadFetch(`${unit.address}/uses/${encodeURIComponent(call.id)}/cancel`, {
    method: "POST",
    headers: { ...unitHeaders(unit), ...ownerHeaders(reader), "content-type": "application/json" },
    body: JSON.stringify({ reason })
  }).catch(() => null);

  if (answered === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  const body: unknown = await answered.json().catch(() => null);
  const kept = typeof body === "object" && body !== null ? body : {};

  if (answered.status === 404 && field(kept, "code") === "not-found") throw fail(404, wording("room.error.background_gone"));
  if (!answered.ok) throw fail(502, wording("room.error.background_stop_failed"));

  const cancelled = field(kept, "state") === "cancelled";

  return { ended: cancelled ? [{ id: call.id, kind: call.kind, tool: call.tool, note: call.note }] : [] };
}

/** The tool host's calls as a source of a room's list of what is under way: those whose wake is for the room, a call
 * naming no room standing in the reader's own private room where its wake goes, each stopped by its cancel. */
export const toolHostCalls: BackgroundSource = {
  async read(room, reader) {
    const calls = await runningCalls(reader);

    if (calls === null) return null;

    // A call naming no room wakes in the private room of the account it is for, the reader's own; asked only where some
    // call names none.
    const ownRoomOf = calls.some((call) => typeof call !== "object" || call === null || typeof Reflect.get(call, "room") !== "number") ? await ownRoom(reader.id) : null;

    return calls.map((call) => backgroundCall(call, room, ownRoomOf)).filter((call): call is BackgroundCall => call !== null);
  },
  stop: cancelCall
};
