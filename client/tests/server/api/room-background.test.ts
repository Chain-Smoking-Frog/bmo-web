import { describe, expect, test } from "bun:test";

import { workCall } from "../../../apps/web/server/utils/background-work";
import { backgroundCall } from "../../../apps/web/server/utils/pocket";
import { wording } from "../../../apps/web/shared/wording";
import { asked, readingIn, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";
import type { AgentLogPage, BackgroundOutput, BackgroundStopped, BackgroundView } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// What is under way for a room (docs/web.md, the room screen's list of what is under way): the tool host's running
// asynchronous calls whose wake is for the room, read on its console face in the reader's own key and role, each a watch, a
// reminder or another call; the background work a supervisor's program still runs for the room, each a subagent, a
// shell command or another kind by its name; and the jobs the room launched that are under way. The administrator and
// whoever governs the room read it and act on it, each act reaching only a line the room's list holds, through the
// verb of the unit that listed it.

const globals: Record<string, unknown> = globalThis;

const ROOM = -7;
// The account leading the room, and a member of it who does not.
const LEADER = 7;
const MEMBER = 8;

const KEPT = [
  { id: "late", tool: "bmo/wait", room: ROOM, agent: "agent-a", startedAt: 3000, state: "running", arguments: { note: "the fetch ended", check: "test -e /done", every: 900 } },
  { id: "early", tool: "bmo/wait", room: ROOM, agent: "agent-a", startedAt: 1000, state: "running", arguments: { note: "look again", seconds: 60 } },
  { id: "other-room", tool: "bmo/wait", room: -8, agent: "agent-a", startedAt: 2000, state: "running", arguments: { note: "not here", seconds: 5 } },
  { id: "plain", tool: "notes/keep", room: ROOM, agent: null, startedAt: 2000, state: "running", arguments: {} },
  { id: "roomless", tool: "bmo/wait", room: null, agent: null, startedAt: 4000, state: "running", arguments: { note: "the owner's", check: "true" } }
];

const receiver = standIn("RECEIVER", (one) => {
  // The reader's own private room, found as anyone's is.
  if (/^\/accounts\/\d+\/private-room$/.test(one.path)) return answer({ account: 5, room: -5 });
  if (one.path === `/rooms/${ROOM}`) return answer({ id: ROOM, privateOf: null, sealed: false, supervisors: [] });
  if (one.path === `/rooms/${ROOM}/leaders`) return answer({ room: ROOM, leaders: [LEADER], units: [] });

  return answer({ code: "not-found", error: "no route" }, 404);
});

let reachable = true;
// Whether the host has dropped the call a cancel names since it listed it.
let forgotten = false;

const pocket = standIn(
  "POCKET",
  (one) => {
    if (!reachable) return answer({ code: "failed", error: "down" }, 500);
    if (one.method === "POST" && forgotten) return answer({ code: "not-found", error: "no such call" }, 404);
    if (one.method === "POST" && one.path === "/uses/early/cancel") return answer({ ...KEPT[1], state: "cancelled" });
    if (one.method === "POST" && one.path === "/uses/late/cancel") return answer({ ...KEPT[0], state: "completed" });

    return one.path.startsWith("/uses?") ? answer({ items: KEPT }) : answer({ code: "no-route", error: "no route" }, 404);
  },
  { headers: true }
);

const WORK = [
  { task: "a1", kind: "subagent", description: "Fetch the model files", command: null, roomId: ROOM, agentName: "agent-a", runName: null, launchedAt: 1500, status: "running" },
  { task: "b2", kind: "shell", description: "", command: "sleep 30", roomId: ROOM, agentName: "agent-a", runName: null, launchedAt: 2500, status: "running" }
];
// A task of the same supervisor in another room, which its program's end takes with it.
const ELSEWHERE = { task: "x9", kind: "subagent", description: "Index the archive", command: null, roomId: -8, agentName: "agent-a", runName: null, launchedAt: 900, status: "running" };

const JOBS = [
  { id: 31, itemId: 401, state: "running", agentName: "agent-b", startedAt: 500, jobWaiting: { for: "road", since: 900_000, resting: null, seat: null, checkout: null, service: null, question: null, parked: null, waits: [] } },
  { id: 32, itemId: 402, state: "reviewing", agentName: "agent-c", startedAt: 3500 }
];

let agencyReachable = true;
// Whether the subagent's record cannot be reached.
let unwritten = false;
const RECORD = { id: 0, agentName: "agent-a", runId: 0, at: 5000, kind: "text", text: "reading", fields: {} };

const agencyUnit = standIn("AGENCY", (one) => {
  if (!agencyReachable) return answer({ code: "failed", error: "down" }, 500);
  if (one.method === "GET" && one.path.startsWith("/background-work?")) return answer({ items: WORK, more: false });
  if (one.method === "POST" && one.path === "/background-work/a1/stop") return answer({ ended: [ELSEWHERE, WORK[0]], programEnded: true, left: [] });
  if (one.method === "POST" && one.path === "/background-work/b2/stop") return answer({ code: "run-working", error: "the supervisor carries a run" }, 409);
  if (one.path.startsWith("/background-work/a1/lines?")) return unwritten ? answer({ code: "no-output", error: "nothing to read" }, 404) : answer({ items: [RECORD], hasMore: true });
  if (one.path.startsWith("/background-work/a1/output?")) return answer({ task: "a1", kind: "subagent", lines: ["one", "two"], more: !one.path.endsWith("all=true"), running: true });
  if (one.path.startsWith("/background-work/b2/output?")) return answer({ code: "no-output", error: "nothing written" }, 404);
  if (one.method === "GET" && one.path.startsWith("/jobs?")) return answer({ items: JOBS, more: false });
  if (one.method === "PATCH" && one.path === "/jobs/31") return answer({ ...JOBS[0], state: "stopped" });

  return answer({ code: "not-found", error: "no route" }, 404);
});

// The items the jobs work on: one filed by the leader's own supervisor, one by somebody else's.
const jobUnit = standIn("JOB", (one) =>
  one.path.startsWith("/items?")
    ? answer({
        items: [
          { id: 401, title: "Mend the build", labels: { account: String(LEADER) } },
          { id: 402, title: "Someone else's item", labels: { account: "99" } }
        ],
        more: false
      })
    : answer({ code: "not-found", error: "no route" }, 404)
);

// The rooms the reader reads, their own private room among them; which rooms those are is the room reach's own test.
const READ = [ROOM, -5];
const list = readingIn(READ, await routeOf<BackgroundView>(import("../../../apps/web/server/api/rooms/[chatId]/background.get")));
const stop = readingIn(READ, await routeOf<BackgroundStopped>(import("../../../apps/web/server/api/rooms/[chatId]/background/[id]/stop.post")));
const output = readingIn(READ, await routeOf<BackgroundOutput>(import("../../../apps/web/server/api/rooms/[chatId]/background/[id]/output.get")));

const log = readingIn(READ, await routeOf<AgentLogPage>(import("../../../apps/web/server/api/rooms/[chatId]/background/[id]/log.get")));

const params = (id?: string): Record<string, string> => ({ chatId: String(ROOM), ...(id === undefined ? {} : { id: encodeURIComponent(id) }) });

// A route asked by a signed-in member who is no platform administrator.
async function asMember<T>(account: number, handler: (event: RouteEvent) => Promise<T>, event: RouteEvent): ReturnType<typeof asked<T>> {
  const session = globals.requireUserSession;

  globals.requireUserSession = async () => ({ sid: `session-${account}`, user: { id: account, name: `member-${account}` } });

  try {
    return await asked(handler, event);
  } finally {
    globals.requireUserSession = session;
  }
}

describe("what is under way for a room", () => {
  test("lists the room's calls, background work and jobs oldest first, each by its kind", async () => {
    pocket.asked.length = 0;

    const calls = (await asked(list, { params: params() })).answer?.calls ?? [];

    expect(calls.map((call) => [call.id, call.kind])).toEqual([
      ["job:31", "job"],
      ["early", "reminder"],
      ["background-work:a1", "subagent"],
      ["plain", "call"],
      ["background-work:b2", "shell"],
      ["late", "watch"],
      ["job:32", "job"]
    ]);
    expect(calls[1]?.until).toBe(61_000);
    expect(calls[5]?.everySeconds).toBe(900);
    expect(calls[5]?.note).toBe("the fetch ended");
    expect(calls[2]).toMatchObject({ note: "Fetch the model files", agent: "agent-a", startedAt: 1500, stop: "program", output: true });
    expect(calls[4]).toMatchObject({ stop: "alone", output: true });
    expect(calls[0]).toMatchObject({ status: "running", agent: "agent-b", stop: "alone", output: false, item: { id: 401, title: "Mend the build" } });
    expect(calls[6]).toMatchObject({ status: "reviewing", item: { id: 402, title: "Someone else's item" } });
    // A job carries what it waits on as the agency answered it beside the job; every other line waits on nothing.
    expect(calls[0]?.waiting).toMatchObject({ for: "road", since: 900_000 });
    expect(calls.filter((call) => call.id !== "job:31").every((call) => call.waiting === null)).toBe(true);
    expect(agencyUnit.asked.some((one) => one.path === `/background-work?roomId=${ROOM}`)).toBe(true);
    expect(agencyUnit.asked.some((one) => one.path.startsWith("/jobs?") && one.path.includes(`roomId=${ROOM}`) && one.path.includes("running=true"))).toBe(true);
    expect(pocket.asked[0]?.path).toBe("/uses?state=running");
    expect([pocket.asked[0]?.headers?.["owner-key"], pocket.asked[0]?.headers?.["owner-role"]]).toEqual(["1", "administrator"]);
  });

  test("reads a reminder by its moment, and a watch with no every as checking each minute", () => {
    expect(backgroundCall({ id: "a", tool: "bmo/wait", room: ROOM, startedAt: 0, arguments: { until: "2026-11-15T12:00:00Z" } }, ROOM, null)?.until).toBe(Date.parse("2026-11-15T12:00:00Z"));
    expect(backgroundCall({ id: "b", tool: "bmo/wait", room: ROOM, startedAt: 0, arguments: { check: "true" } }, ROOM, null)?.everySeconds).toBe(60);
    expect(backgroundCall({ id: "c", tool: "bmo/wait", room: -8, startedAt: 0, arguments: {} }, ROOM, null)).toBeNull();
  });

  test("notes a shell command launched with no description by its command, and any other kind by its name", () => {
    expect(workCall(WORK[1]!).note).toBe("sleep 30");
    expect(workCall({ ...WORK[0]!, kind: "MCP task", description: "" })).toMatchObject({ kind: "call", tool: "MCP task", note: null, stop: "program" });
  });

  test("stands a call naming no room in the reader's own private room alone", async () => {
    agencyReachable = false;

    try {
      expect((await asked(list, { params: { chatId: "-5" } })).answer?.calls.map((call) => call.id)).toEqual(["roomless"]);
    } finally {
      agencyReachable = true;
    }

    expect((await asked(list, { params: params() })).answer?.calls.map((call) => call.id)).not.toContain("roomless");
    expect(receiver.asked.some((one) => /^\/accounts\/\d+\/private-room$/.test(one.path))).toBe(true);
  });

  test("leaves out the part of a unit that cannot be read, and answers none where none can", async () => {
    reachable = false;

    try {
      expect((await asked(list, { params: params() })).answer?.calls.map((call) => call.kind)).toEqual(["job", "subagent", "shell", "job"]);
      agencyReachable = false;
      expect((await asked(list, { params: params() })).answer).toEqual({ calls: [] });
    } finally {
      reachable = true;
      agencyReachable = true;
    }
  });
});

describe("who reads it and acts on it", () => {
  test("answers a room the reader does not read as if it did not stand", async () => {
    expect((await asked(list, { params: { chatId: "-9" } })).status).toBe(404);
  });

  test("refuses a member who does not govern the room, asking no unit", async () => {
    pocket.asked.length = 0;
    agencyUnit.asked.length = 0;

    const read = await asMember(MEMBER, list, { params: params() });
    const stopped = await asMember(MEMBER, stop, { params: params("early") });

    expect([read.status, stopped.status]).toEqual([403, 403]);
    expect(read.message).toBe(wording("room.error.not_room_leader"));
    expect(pocket.asked).toEqual([]);
    expect(agencyUnit.asked).toEqual([]);
  });

  test("lets the room's leader read it, a job's item standing only where the leader may open it", async () => {
    const calls = (await asMember(LEADER, list, { params: params() })).answer?.calls ?? [];

    expect(calls.find((call) => call.id === "job:31")?.item).toEqual({ id: 401, title: "Mend the build" });
    expect(calls.find((call) => call.id === "job:32")?.item).toBeNull();
    expect(jobUnit.asked.some((one) => one.path.startsWith("/items?"))).toBe(true);
  });

  test("lets the room's leader stop a line", async () => {
    pocket.asked.length = 0;

    expect((await asMember(LEADER, stop, { params: params("early") })).answer?.ended.map((one) => one.id)).toEqual(["early"]);
    expect(pocket.asked.at(-1)?.path).toBe("/uses/early/cancel");
    // The leader is no platform administrator, so the tool host is asked in their own key and the member's role.
    expect([pocket.asked.at(-1)?.headers?.["owner-key"], pocket.asked.at(-1)?.headers?.["owner-role"]]).toEqual([String(LEADER), "member"]);
  });
});

describe("a line's stop", () => {
  test("refuses a line the room's list does not hold, asking no unit to stop anything", async () => {
    pocket.asked.length = 0;
    agencyUnit.asked.length = 0;

    for (const id of ["other-room", "background-work:x9", "job:99"]) {
      expect((await asked(stop, { params: params(id) })).status).toBe(404);
    }

    expect(pocket.asked.filter((one) => one.method === "POST")).toEqual([]);
    expect(agencyUnit.asked.filter((one) => one.method !== "GET")).toEqual([]);
  });

  test("cancels a call on the tool host for the reader who keeps the list, the agent woken with its reason", async () => {
    const stopped = await asked(stop, { params: params("early"), body: { reason: "no longer needed" } });
    const cancel = pocket.asked.at(-1);

    expect(stopped.answer).toEqual({ ended: [{ id: "early", kind: "reminder", tool: "bmo/wait", note: "look again" }] });
    expect(cancel).toMatchObject({ method: "POST", path: "/uses/early/cancel", body: { reason: "no longer needed" } });
    expect([cancel?.headers?.["owner-key"], cancel?.headers?.["owner-role"]]).toEqual(["1", "administrator"]);
  });

  test("says nothing ended where the call had already ended", async () => {
    expect((await asked(stop, { params: params("late") })).answer).toEqual({ ended: [] });
  });

  test("says the stop failed where the tool host serves no cancel", async () => {
    pocket.asked.length = 0;

    const refused = await asked(stop, { params: params("plain") });

    expect(pocket.asked.at(-1)).toMatchObject({ method: "POST", path: "/uses/plain/cancel" });
    expect([refused.status, refused.message]).toEqual([502, wording("room.error.background_stop_failed")]);
  });

  test("says a call is gone where the tool host holds it no more", async () => {
    forgotten = true;

    try {
      const refused = await asked(stop, { params: params("early") });

      expect([refused.status, refused.message]).toEqual([404, wording("room.error.background_gone")]);
    } finally {
      forgotten = false;
    }
  });

  test("stops background work through the agency's verb, the asked task first and its program's others after it", async () => {
    const stopped = await asked(stop, { params: params("background-work:a1") });

    expect(stopped.answer?.ended.map((one) => one.id)).toEqual(["background-work:a1", "background-work:x9"]);
    expect(agencyUnit.asked.at(-1)).toMatchObject({ method: "POST", path: "/background-work/a1/stop" });
  });

  test("says the agency's refusal while the supervisor carries a run in the pack's sentence", async () => {
    const refused = await asked(stop, { params: params("background-work:b2") });

    expect(refused.status).toBe(409);
    expect(refused.message).toBe(wording("room.error.background_run_working"));
  });

  test("stops a job by its state on the agency", async () => {
    const stopped = await asked(stop, { params: params("job:31") });

    expect(stopped.answer?.ended.map((one) => one.id)).toEqual(["job:31"]);
    expect(agencyUnit.asked.at(-1)).toMatchObject({ method: "PATCH", path: "/jobs/31", body: { state: "stopped" } });
  });
});

describe("a line's output", () => {
  test("reads background work's last lines, or the whole of it", async () => {
    expect((await asked(output, { params: params("background-work:a1") })).answer).toEqual({ lines: ["one", "two"], more: true, running: true });
    expect(agencyUnit.asked.at(-1)?.path).toBe("/background-work/a1/output?lines=200");
    expect((await asked(output, { params: params("background-work:a1"), query: { all: "1" } })).answer?.more).toBe(false);
    expect(agencyUnit.asked.at(-1)?.path).toBe("/background-work/a1/output?all=true");
  });

  test("stands a task that wrote nothing as empty", async () => {
    expect((await asked(output, { params: params("background-work:b2") })).answer).toEqual({ lines: [], more: false, running: true });
  });

  test("is refused for a line that keeps no output", async () => {
    expect((await asked(output, { params: params("early") })).status).toBe(404);
    expect((await asked(output, { params: params("job:31") })).status).toBe(404);
  });
});

describe("a subagent's log", () => {
  const sub = (query: Record<string, unknown> = {}) => asked(log, { params: params("background-work:a1"), query });

  test("reads its record as log lines, the place and the limit reaching the agency", async () => {
    const page = (await sub()).answer;

    expect(page?.hasMore).toBe(true);
    expect(page?.lines).toMatchObject([{ id: 0, agent: "agent-a", at: 5, kind: "text", text: "reading" }]);
    await sub({ after: "0", limit: "20" });
    expect(agencyUnit.asked.at(-1)?.path).toBe("/background-work/a1/lines?after=0&limit=20");
    await sub({ before: "40", after: "3", limit: "20" });
    expect(agencyUnit.asked.at(-1)?.path).toBe("/background-work/a1/lines?before=40&limit=20");
  });

  test("stands an empty page where nothing can be read yet", async () => {
    unwritten = true;

    try {
      expect((await sub()).answer).toEqual({ lines: [], hasMore: false });
    } finally {
      unwritten = false;
    }
  });

  test("is refused for a line that is no subagent, and answers ended for one the list has dropped", async () => {
    expect((await asked(log, { params: params("background-work:b2") })).status).toBe(404);
    expect((await asked(log, { params: params("background-work:x9") })).answer).toEqual({ lines: [], hasMore: false, ended: true });
  });

  test("never says ended while the agency cannot be read", async () => {
    agencyReachable = false;

    try {
      expect((await sub()).status).toBe(503);
    } finally {
      agencyReachable = true;
    }
  });
});
