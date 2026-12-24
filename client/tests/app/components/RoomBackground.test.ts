import { describe, expect, test } from "bun:test";

import { elapsedSeconds, kindWord, lineName, lineRoute, stopQuestion, stoppedNotice, stopWords } from "../../../apps/web/app/domain/room-background";
import { wording } from "../../../apps/web/shared/wording";

import type { BackgroundCall } from "../../../apps/web/shared/types";

// What is under way for a room, read from the files that ship, and the words its
// lines and acts take (docs/web.md, the room screen's list of what is under way).

const source = await Bun.file(new URL("../../../apps/web/app/components/RoomBackground.vue", import.meta.url)).text();
const list = await Bun.file(new URL("../../../apps/web/app/components/RoomBackgroundList.vue", import.meta.url)).text();

const line = (over: Partial<BackgroundCall>): BackgroundCall => ({
  id: "background-work:a1",
  kind: "subagent",
  tool: "subagent",
  note: "Fetch the model files",
  everySeconds: null,
  until: null,
  agent: "agent-a",
  startedAt: 1_700_000_000_000,
  stop: "program",
  output: true,
  ...over
});

describe("the list", () => {
  test("reads its times off one clock it hands down, so a tick redraws the times alone", () => {
    expect(source).toContain("provideBackgroundClock(now);");
    expect(list).toContain("const now = useBackgroundClock();");
    expect(elapsedSeconds(line({ startedAt: 1_700_000_000_000 }), 1_700_000_065)).toBe(65);
    expect(elapsedSeconds(line({ startedAt: 1_700_000_000_000 }), 1_699_999_990)).toBe(0);
  });
});

describe("the words a line takes", () => {
  test("names a watch and any other call by the pack's words or its tool", () => {
    expect(kindWord(line({ kind: "watch" }), wording)).toBe(wording("room.label.background_watch"));
    expect(kindWord(line({ kind: "call", tool: "notes/keep" }), wording)).toBe("notes/keep");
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
      description: wording("room.message.background_ended_with", { names: lineName(other, wording) })
    });
    expect(stoppedNotice(asked, { ended: [] }, wording).title).toBe(wording("room.message.background_already_ended"));
  });

  test("addresses a line's act by its id, encoded", () => {
    expect(lineRoute(-7, line({}), "stop")).toBe("/api/rooms/-7/background/background-work%3Aa1/stop");
  });
});
