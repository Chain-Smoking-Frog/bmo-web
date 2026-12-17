import { agency, agencyCall, agencyRoute } from "./agency";
import { asLine } from "./agentlog";

import type { BackgroundWork, LogLine } from "@agency/client";
import type { BackgroundSource } from "./room-background";
import type { AgentLogPage, BackgroundCall, BackgroundOutput, BackgroundStopped } from "#shared/types";

// The background work a supervisor's program still runs for a room after the send that launched it (the agency's
// `docs/api.md`, 「background-work」), which the room screen's list of what is under way stands beside the tool host's
// calls, with the agency's own verbs to stop a task and to read what it wrote (docs/web.md, the room screen's list of
// what is under way).

// A task's line names it by the agency's task id under this mark, so its id is never taken for another source's.
const MARK = "background-work:";

// The most lines one page of a task's record is asked for.
const LINES_PAGE = 500;

// How many of a task's last lines the list's output opens with.
export const OUTPUT_LINES = 200;

// The kind of task that ends alone; any other ends only with the supervisor's program, which takes every background
// task of that supervisor with it.
const ENDS_ALONE = "shell";

/** One task as the list shows it: a subagent or a shell command by its kind, any other kind the program names by
 * that name, as any other call stands by its tool's; its note the description it was launched with, a shell's
 * command where it has none; its moment the send's end its launch was written down at. */
export function workCall(work: BackgroundWork): BackgroundCall {
  const command = work.command?.trim() ?? "";
  const note = work.description.trim() !== "" ? work.description : command !== "" ? command : null;

  return {
    id: `${MARK}${work.task}`,
    kind: work.kind === "subagent" || work.kind === "shell" ? work.kind : "call",
    tool: work.kind,
    note,
    everySeconds: null,
    until: null,
    agent: work.agentName ?? null,
    startedAt: work.launchedAt,
    status: "running",
    stop: work.kind === ENDS_ALONE ? "alone" : "program",
    output: true,
    item: null,
    waiting: null
  };
}

/** The background work still running for this room, as the agency lists it; null where the agency cannot be read. */
export async function roomWork(room: number): Promise<BackgroundCall[] | null> {
  try {
    const page = await agencyCall(agency().GET("/background-work", { params: { query: { roomId: room } } }));

    return page.items.map(workCall);
  } catch {
    return null;
  }
}

// The agency's answers to its background work verbs (the agency's `docs/api.md`, 「background-work」), which the
// published client the console vendors does not name yet (docs/boundary.md, 「Gaps the console meets」). Both are
// asked through these calls alone, so they are the one place to move onto the client's own typed routes.
export interface WorkStopped {
  ended: BackgroundWork[];
  programEnded: boolean;
  left: number[];
}

export interface WorkOutput {
  task: string;
  kind: string;
  lines: string[];
  more: boolean;
  running: boolean;
}

// The agency's refusals of these verbs, each said in the pack's sentence for it.
const WORK_CODES: Readonly<Record<string, string>> = {
  "not-found": "room.error.background_gone",
  "run-working": "room.error.background_run_working",
  "no-output": "room.error.background_no_output",
  "no-lines": "room.error.background_gone"
};

/** Stops one task through the agency's verb, as `service:web`; never a process ended from here. */
export async function stopWork(task: string, reason: string): Promise<WorkStopped> {
  return await agencyRoute<WorkStopped>("POST", `/background-work/${encodeURIComponent(task)}/stop`, { reason }, { codes: WORK_CODES });
}

/** What one task wrote: its last `lines`, or the whole of it. */
export async function workOutput(task: string, asked: { lines: number } | { all: true }): Promise<WorkOutput> {
  const query = "all" in asked ? "all=true" : `lines=${asked.lines}`;

  return await agencyRoute<WorkOutput>("GET", `/background-work/${encodeURIComponent(task)}/output?${query}`, undefined, { codes: WORK_CODES });
}

/** One page of a subagent's record as log lines: the newest, or the page before or after an id. An id of nought names a
 * line here, the record's first. */
export async function workLines(task: string, read: { before?: number; after?: number }, limit: number): Promise<{ items: LogLine[]; hasMore: boolean }> {
  const search = new URLSearchParams();

  if (read.before !== undefined) search.set("before", String(read.before));
  else if (read.after !== undefined) search.set("after", String(read.after));

  search.set("limit", String(Math.min(limit, LINES_PAGE)));

  return await agencyRoute<{ items: LogLine[]; hasMore: boolean }>("GET", `/background-work/${encodeURIComponent(task)}/lines?${search}`, undefined, { codes: WORK_CODES });
}

function taskOf(call: BackgroundCall): string {
  return call.id.slice(MARK.length);
}

// Whether a refusal is the agency's word that a task wrote nothing.
function wroteNothing(error: unknown): boolean {
  return (error as { data?: { code?: unknown } } | null)?.data?.code === "no-output";
}

/** The agency's background work as a source of a room's list of what is under way: stopped and read through the
 * agency's own verbs. */
export const backgroundWork: BackgroundSource = {
  read: roomWork,

  async stop(call, reason): Promise<BackgroundStopped> {
    const answer = await stopWork(taskOf(call), reason);
    const ended = answer.ended.map(workCall).map(({ id, kind, tool, note }) => ({ id, kind, tool, note }));

    // The line asked first, then whatever its program's end took with it.
    return { ended: [...ended.filter((one) => one.id === call.id), ...ended.filter((one) => one.id !== call.id)] };
  },

  async output(call, all): Promise<BackgroundOutput> {
    try {
      const wrote = await workOutput(taskOf(call), all ? { all: true } : { lines: OUTPUT_LINES });

      return { lines: wrote.lines, more: wrote.more, running: wrote.running };
    } catch (error) {
      // A task that has written nothing is no failure: its output stands empty.
      if (wroteNothing(error)) return { lines: [], more: false, running: true };
      throw error;
    }
  },

  async lines(call, read, limit): Promise<AgentLogPage> {
    try {
      const page = await workLines(taskOf(call), read, limit);

      return { lines: page.items.map(asLine), hasMore: page.hasMore };
    } catch (error) {
      if (wroteNothing(error)) return { lines: [], hasMore: false };
      throw error;
    }
  }
};
