import { describe, expect, test } from "bun:test";

import { elapsedSeconds, kindWord, lineName, lineRoute, stateKey, stopQuestion, stoppedNotice, stopWords, waitWords } from "../../../apps/web/app/domain/room-background";
import { wording } from "../../../apps/web/shared/wording";

import type { BackgroundCall, JobWait } from "../../../apps/web/shared/types";

// What is under way for a room, read from the files that ship and the room screen that places them, and the words its
// lines and acts take (docs/web.md, the room screen's list of what is under way).

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomBackground.vue", import.meta.url)).text();
const list = await Bun.file(new URL("../../../apps/web/app/components/RoomBackgroundList.vue", import.meta.url)).text();
const output = await Bun.file(new URL("../../../apps/web/app/components/RoomBackgroundOutput.vue", import.meta.url)).text();
const room = await Bun.file(new URL("../../../apps/web/app/pages/rooms/[chatId].vue", import.meta.url)).text();

const line = (over: Partial<BackgroundCall>): BackgroundCall => ({
  id: "background-work:a1",
  kind: "subagent",
  tool: "subagent",
  note: "Fetch the model files",
  everySeconds: null,
  until: null,
  agent: "agent-a",
  startedAt: 1_700_000_000_000,
  status: "running",
  stop: "program",
  output: true,
  item: null,
  waiting: null,
  ...over
});

// A job of the room waiting for a seat another agent holds, since a moment of its own after it started.
const seatWait = (since: number | null): JobWait => ({
  for: "seat",
  since,
  resting: null,
  seat: "worker-03",
  checkout: null,
  service: null,
  question: null,
  parked: null,
  check: null,
  orderer: null,
  owes: null,
  waits: []
});

describe("the list", () => {
  test("stands only where something is under way, for the administrator and whoever governs the room", () => {
    // What it shows is held while the list closes on the last of it ending, so the button stands on what it shows.
    expect(source).toContain('v-if="shown !== null"');
    expect(room).toContain('<RoomBackground v-if="administrator || governs" v-model:open="backgroundOpen" v-model:count="backgroundCount" :chat-id="chatId" />');
  });

  test("is read as the screen opens, every minute, each time it opens and after every stop", () => {
    expect(source).toContain("const EVERY_MS = 60_000;");
    expect(source).toContain("timer = setInterval(() => void read(), EVERY_MS);");
    expect(source).toContain("if (now) void read();");
    expect(source).toMatch(/finally \{\s+stopping\.value = null;\s+await read\(\);/);
  });

  test("reads its times off one clock it hands down, so a tick redraws the times alone", () => {
    expect(source).toContain("provideBackgroundClock(now);");
    expect(list).toContain("const now = useBackgroundClock();");
    expect(elapsedSeconds(line({ startedAt: 1_700_000_000_000 }), 1_700_000_065)).toBe(65);
    expect(elapsedSeconds(line({ startedAt: 1_700_000_000_000 }), 1_699_999_990)).toBe(0);
  });

  test("offers on each line the acts the server says it takes, and nothing else", () => {
    expect(list).toContain('v-if="call.output"');
    expect(list).toContain('v-if="call.stop !== null"');
    expect(list).toContain('v-if="call.item !== null"');
    expect(list).toContain(":to=\"{ query: { ...route.query, todo: String(call.item.id) } }\"");
  });

  test("reads itself again as the agency says a job of the room started, changed or ended", () => {
    expect(source).toContain('on: ["agency-background", "worker-run"], where: (event) => event.chatId === props.chatId');
  });

  test("marks a job that waits with a still mark and its wait's words under its head", () => {
    expect(list).toContain('<UIcon v-if="waitWords(call, t) !== null" name="i-material-symbols-pending-outline" class="size-4 shrink-0 text-muted" aria-hidden="true" data-background-wait-mark />');
    expect(list).toContain('data-background-wait>{{ waitWords(call, t) }}</span>');
  });

  test("marks a line that runs with a turning mark, and its time at the line's right end", () => {
    expect(list).toContain('<UIcon v-else name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin text-muted" aria-hidden="true" />');
    expect(list).toContain('<span class="shrink-0 text-sm whitespace-nowrap text-muted tabular-nums" data-background-state>');
  });

  test("opens what a line wrote in a dialog standing outside the list, which may close under it", () => {
    expect(source.indexOf("<RoomBackgroundOutput")).toBeGreaterThan(source.lastIndexOf("</UDrawer>"));
    expect(output).toContain('$t(\'room.action.background_output_all\')');
    expect(output).toContain("font-mono");
    // A subagent's is its log in the agent log view, read from the line's log route.
    expect(output).toContain("<AgentLogView");
    expect(output).toContain("'log'");
  });

  test("asks before a stop", () => {
    expect(source).toContain("await confirm(stopQuestion(call, t))");
  });
});

describe("the words a line takes", () => {
  test("names a job, a watch and any other call by the pack's words or its tool", () => {
    expect(kindWord(line({ kind: "job", tool: "job" }), wording)).toBe(wording("room.label.background_job"));
    expect(kindWord(line({ kind: "watch" }), wording)).toBe(wording("room.label.background_watch"));
    expect(kindWord(line({ kind: "call", tool: "notes/keep" }), wording)).toBe("notes/keep");
  });

  test("says a job's state as the job stands", () => {
    expect(stateKey(line({ status: "reviewing" }))).toBe("room.message.background_reviewing");
    expect(stateKey(line({ status: "running" }))).toBe("room.message.background_running");
  });

  test("says a waiting job by how long its wait has stood, in the words an agent's row says it", () => {
    const waiting = line({ kind: "job", tool: "job", startedAt: 1_000, waiting: seatWait(400_000_000) });

    expect(stateKey(waiting)).toBe("room.message.background_waiting");
    // Counted from the wait's own beginning, not the job's start; with no moment for the wait, from the start.
    expect(elapsedSeconds(waiting, 400_090)).toBe(90);
    expect(elapsedSeconds(line({ kind: "job", tool: "job", startedAt: 1_000, waiting: seatWait(null) }), 1_090)).toBe(90);
    expect(waitWords(waiting, wording)).toBe(`${wording("todo.label.job_wait_seat")} · worker-03`);
    expect(waitWords(line({ kind: "job", tool: "job" }), wording)).toBeNull();
  });

  test("names a job by its item", () => {
    expect(lineName(line({ kind: "job", tool: "job", note: null, item: { id: 401, title: "Mend the build" } }), wording)).toBe(`${wording("room.label.background_job")} · #401 Mend the build`);
  });

  test("releases a watch and stops anything else", () => {
    expect(stopWords(line({ kind: "watch" })).action).toBe("room.action.background_release");
    expect(stopWords(line({ kind: "shell" })).action).toBe("room.action.background_stop");
  });

  test("warns that a stop ending the supervisor's program ends its other tasks, and only then", () => {
    expect(stopQuestion(line({ stop: "program" }), wording).effect).toBe(wording("room.message.background_stop_program"));
    expect(stopQuestion(line({ kind: "shell", stop: "alone" }), wording).effect).toBeNull();
  });

  test("says what else a stop ended, or that the line had already ended", () => {
    const asked = line({});
    const other = { id: "background-work:x9", kind: "subagent" as const, tool: "subagent", note: "Index the archive" };

    expect(stoppedNotice(asked, { ended: [asked, other] }, wording)).toEqual({
      title: wording("room.message.background_stopped"),
      description: wording("room.message.background_ended_with", { names: lineName({ ...other, item: null }, wording) })
    });
    expect(stoppedNotice(asked, { ended: [] }, wording).title).toBe(wording("room.message.background_already_ended"));
  });

  test("addresses a line's act by its id, encoded", () => {
    expect(lineRoute(-7, line({}), "stop")).toBe("/api/rooms/-7/background/background-work%3Aa1/stop");
  });
});
