import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { AGENT_LOG_OPENING_SIZE, AGENT_LOG_PAGE_SIZE } from "../../../apps/web/shared/config";

import { computed, ref } from "vue";

import { answerText, buildLog, GENERIC_TOOL_ICON, kindLook, knownKind, logFigures, lineLook, resultPreview, reviewWords, scopeOfPlace, toolArguments, toolCall, toolChip, useAgentLog } from "../../../apps/web/app/domain/log";

import type { AgentLogKind, AgentLogLine, AgentLogPage, AgentLogState } from "../../../apps/web/shared/types";
import KO from "../../fixtures/app/domain/log.test.ko.json";

// The host's zone, which a run's clock is read in.
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

interface LineFields {
  id: number;
  kind: AgentLogKind;
  run?: string;
  name?: string | null;
  parent?: string | null;
  ref?: string | null;
  text?: string;
  state?: AgentLogState | null;
}

function line({ id, kind, run = "gate:1", name = null, parent = null, ref = null, text = "", state = null }: LineFields): AgentLogLine {
  // The tool as the server hands it with the line (`client/server/utils/agentlog.ts`).
  const tool = name === null || (kind !== "tool" && kind !== "tool-result") ? null : { name: name.replace(/^mcp__[^_]+(?:_[^_]+)*__/, ""), icon: null };

  return { id, agent: "worker", run, chatId: -1001, at: 100 + id, kind, name, tool, parent, ref, state, truncated: false, text, patches: [], patchesMore: 0 };
}

describe("buildLog", () => {
  test("a result sits under the call it answers rather than beside it", () => {
    const rows = buildLog([
      line({ id: 1, kind: "tool", name: "Read", ref: "t1" }),
      line({ id: 2, kind: "tool-result", name: "Read", ref: "t1", text: KO.line_31 }),
      line({ id: 3, kind: "text", text: KO.line_32 })
    ]);

    expect(rows.map((row) => row.key)).toEqual(["1", "3"]);
    expect(rows[0]?.results.map((result) => result.text)).toEqual([KO.line_36]);
  });

  test("a result whose call has scrolled out of the window stands on its own", () => {
    const rows = buildLog([line({ id: 9, kind: "tool-result", ref: "gone", text: KO.line_40 })]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.results).toEqual([]);
    expect(rows[0]?.depth).toBe(0);
  });

  test("a co-worker's branch is indented one step under the Task call it came from", () => {
    const rows = buildLog([
      line({ id: 1, kind: "tool", name: "Task(scout)", ref: "task1" }),
      line({ id: 2, kind: "tool", name: "Grep", parent: "task1", ref: "t2" }),
      line({ id: 3, kind: "tool-result", parent: "task1", ref: "t2", text: KO.line_51 }),
      line({ id: 4, kind: "text", text: KO.line_52 })
    ]);

    expect(rows.map((row) => row.depth)).toEqual([0, 1, 0]);
    expect(rows[1]?.results.map((result) => result.text)).toEqual([KO.line_56]);
    expect(rows[2]?.key).toBe("4");
  });

  test("an empty log has no rows at all", () => {
    expect(buildLog([])).toEqual([]);
  });
});

// Each run of a log is one step of the progress stepper (docs/web.md, 「Agent screen」).
describe("how a line is shown", () => {
  // A call wears its tool's own name as its chip, a shell call `Bash` like any other, with no kind
  // word before it and no badge for the server it came from.
  test("a call wears its tool's own name and icon as its chip", () => {
    expect(toolChip({ kind: "tool", tool: { name: "Bash", icon: null } })).toEqual({ label: "Bash", icon: GENERIC_TOOL_ICON });
    expect(toolChip({ kind: "tool", tool: { name: "memory_add", icon: "material-symbols:cognition-2-outline-sharp" } })).toEqual({
      label: "memory_add",
      icon: "material-symbols:cognition-2-outline-sharp",
    });
    expect(toolChip(line({ id: 1, kind: "tool", name: "mcp__web__web_search" }))).toEqual({ label: "web_search", icon: GENERIC_TOOL_ICON });
  });

  test("every kind wears its own word", () => {
    expect(kindLook(wording, "thinking").label).toBe(KO.line_89);
    expect(kindLook(wording, "tool-result").label).toBe(wording("agents.label.line_tool_result"));
    expect(kindLook(wording, KO.line_91).label).toBe(KO.line_91_2);
  });

  test("what a run or the bot wrote is words, and what records the run — its prompt included — is not", () => {
    for (const kind of ["thinking", "text", "note", "end"]) {
      expect(kindLook(wording, kind).words).toBe(true);
    }

    for (const kind of ["start", "prompt", "tool", "tool-result", KO.line_99]) {
      expect(kindLook(wording, kind).words).toBe(false);
    }
  });

  test("the prompt a session was launched with wears its own word, and a round's prompt does not", () => {
    expect(lineLook(wording, { kind: "prompt", name: "system" })).toMatchObject({ label: KO.line_105, words: false });
    expect(lineLook(wording, { kind: "prompt", name: null }).label).toBe(KO.line_106);
    expect(lineLook(wording, { kind: "text", name: "system" }).label).toBe(wording("agents.label.line_text"));
  });

  test("what the owner said to a worker reads as their words, whole, and not as a prompt a run was handed", () => {
    expect(lineLook(wording, { kind: "prompt", name: "word" })).toMatchObject({ label: wording("agents.label.line_word"), words: true });
  });

  test("a note that records a move of a job's review wears the review's word and is told in the console's words", () => {
    const move = (code: string, stage: number | null, actor: "supervisor" | "owner" | "verifier" | "agency") => ({ review: { code, stage, round: 2, actor } });

    expect(lineLook(wording, { kind: "note", name: null, ...move("rejected", 2, "supervisor") })).toMatchObject({
      label: wording("agents.label.line_review"),
      words: true
    });
    // A note with no review stays a plain note.
    expect(lineLook(wording, { kind: "note", name: null, review: null }).label).toBe(wording("agents.label.line_note"));

    expect(reviewWords(wording, move("rejected", 2, "supervisor"))).toBe(
      [wording("todo.label.review_stage", { stage: 2, round: 2 }), wording("agents.label.review_actor_supervisor"), wording("todo.label.review_rejection")].join(" · ")
    );
    // The agency's own moves name no actor, and a review with no stage is the final report's.
    expect(reviewWords(wording, move("retold", null, "agency"))).toBe(
      [wording("todo.label.review_final", { round: 2 }), wording("agents.label.review_move_retold")].join(" · ")
    );
    expect(reviewWords(wording, move("passed", 1, "owner"))).toContain(wording("agents.label.review_actor_owner"));
    // A move the console has no word for, and a line that records none, stand as the sentence they were written with.
    expect(reviewWords(wording, move("moon-battery", 1, "supervisor"))).toBeNull();
    expect(reviewWords(wording, { review: null })).toBeNull();
    expect(reviewWords(wording, {})).toBeNull();
  });

  test("each sort of thing a round was handed wears the owner's own word for it", () => {
    const sorts: [string, string][] = [
      ["room", KO.line_116],
      ["memory", KO.line_117],
      ["person", KO.line_118],
      ["document", KO.line_119],
      ["situation", KO.line_121],
      ["knowledge", KO.line_122],
      ["archive", KO.line_123]
    ];

    for (const [name, label] of sorts) {
      expect(lineLook(wording, { kind: "context", name })).toEqual({ label, color: "success", words: false });
    }

    // They are one family and read as one: the word is what tells them apart, not the tone.
    expect(new Set(sorts.map(([name]) => lineLook(wording, { kind: "context", name }).color))).toEqual(new Set(["success"]));
  });

  test("what a round was handed is a record, and a sort the screen does not know still says it was handed", () => {
    expect(lineLook(wording, { kind: "context", name: "archive" }).words).toBe(false);
    expect(lineLook(wording, { kind: "context", name: KO.line_136 }).label).toBe(KO.line_136_2);
    expect(lineLook(wording, { kind: "context", name: null }).label).toBe(KO.line_137);
    // And it is not the tone of a tool call or of the chat agent's own words, so the buckets stand apart.
    expect(lineLook(wording, { kind: "context", name: "person" }).color).not.toBe(kindLook(wording, "tool").color);
    expect(lineLook(wording, { kind: "context", name: "person" }).color).not.toBe(kindLook(wording, "text").color);
  });

  test("a result and every other line keep their kind's word", () => {
    expect(toolChip({ kind: "tool-result", tool: { name: "Bash", icon: null } })).toBeNull();
    expect(toolChip({ kind: "prompt", tool: null })).toBeNull();
    expect(toolChip({ kind: "tool", tool: null })).toBeNull();
  });
});

describe("what a tool call shows on its own row", () => {
  const input = (fields: Record<string, unknown>): string => JSON.stringify(fields);

  test("a Bash call shows the command and the description it came with", () => {
    const call = toolCall(
      "Bash",
      input({
        command: 'cat client/app/domain/settings.ts; echo "----STATUS DEPTH----"; grep -n "depthLabel" -A8 client/app/domain/status.ts | head -30',
        description: "Read settings domain"
      })
    );

    expect(call.head).toBe(
      'cat client/app/domain/settings.ts; echo "----STATUS DEPTH----"; grep -n "depthLabel" -A8 client/app/domain/status.ts | head -30'
    );
    expect(call.description).toBe("Read settings domain");
  });

  test("a very long command stands on the row whole, with no ellipsis of ours", () => {
    const command = `for file in ${"a/very/long/path/to/one/more/file.ts ".repeat(40)}; do bunx tsc --noEmit "$file"; done`;
    const call = toolCall("Bash", input({ command }));

    expect(call.head).toBe(command.replace(/\s+/g, " ").trim());
    expect(call.head.length).toBeGreaterThan(1000);
    expect(call.head).not.toContain("…");
  });

  test("a command written over several lines reads as one flowing line", () => {
    expect(toolCall("Bash", input({ command: "cd /repo\n  bun test\n" })).head).toBe("cd /repo bun test");
  });

  test("each tool shows the argument that tells what it did", () => {
    expect(toolCall("Read", input({ file_path: "/repo/src/todo.ts" })).head).toBe("/repo/src/todo.ts");
    expect(toolCall("Grep", input({ pattern: "depthLabel", path: "client/app", output_mode: "content" })).head).toBe(
      "depthLabel · client/app"
    );
    expect(toolCall("Glob", input({ pattern: "**/*.vue" })).head).toBe("**/*.vue");
    expect(toolCall("Edit", input({ file_path: "/repo/web/app.vue", old_string: "a", new_string: "b" })).head).toBe(
      "/repo/web/app.vue"
    );
    expect(toolCall("WebSearch", input({ query: "Deno 2.9 release" })).head).toBe("Deno 2.9 release");
    expect(toolCall("Skill", input({ skill: "workflow-authoring" })).head).toBe("workflow-authoring");
  });

  test("a co-worker launch shows what it was told to do, and its own description beside it", () => {
    const call = toolCall("Agent", input({ description: "PostgreSQL version", prompt: "Find the latest stable release" }));

    expect(call.head).toBe("Find the latest stable release");
    expect(call.description).toBe("PostgreSQL version");
  });

  test("an MCP call lays out its own arguments, since no rule is written for it", () => {
    expect(toolCall("mcp__web__web_fetch", input({ url: "https://example.dev/a", max_chars: 1200 })).head).toBe(
      "url=https://example.dev/a · max_chars=1200"
    );
    expect(toolCall("mcp__chrome-devtools__click", input({ pageId: 3, uid: "2_68" })).head).toBe("pageId=3 · uid=2_68");
  });

  test("a line the writer cut still says what it can", () => {
    const cut = '{"script":"export const meta = {\\n  name: \'review-changes\',';

    expect(toolCall("Workflow", cut).head).toBe("export const meta = { name: 'review-changes',");
  });

  test("an argument the tool already tells with is not repeated as its description", () => {
    const call = toolCall("ScheduleWakeup", JSON.stringify({ reason: KO.line_215, delaySeconds: 1200 }));

    expect(call.head).toBe(KO.line_217);
    expect(call.description).toBeNull();
  });

  test("a call with nothing readable in it leaves the row to the fold", () => {
    expect(toolCall("Bash", "{}")).toEqual({ head: "", description: null });
    expect(toolCall(null, "not json at all")).toEqual({ head: "", description: null });
  });
});

describe("what a call's fold reads out of it", () => {
  const input = (fields: Record<string, unknown>): string => JSON.stringify(fields);

  const value = (text: string, name: string): string =>
    toolArguments(text).args.find((argument) => argument.name === name)?.value ?? "";

  test("a command written over several lines stands exactly as it was sent", () => {
    const command = "cd /repo\n  bun test\n\tbunx tsc --noEmit";

    expect(value(input({ command, description: KO.line_236 }), "command")).toBe(
      "cd /repo\n  bun test\n\tbunx tsc --noEmit"
    );
  });

  test("a value with a newline in it, or a long one, takes a block of its own", () => {
    const { args } = toolArguments(input({ file_path: "/repo/web/app.vue", old_string: "a\nb" }));

    expect(args.map((argument) => [argument.name, argument.block])).toEqual([
      ["file_path", false],
      ["old_string", true]
    ]);
    expect(toolArguments(input({ query: "x".repeat(200) })).args[0]?.block).toBe(true);
  });

  test("a value that is no string reads as its named fields and rows, never as JSON", () => {
    expect(value(input({ pages: { from: 1, to: 3 } }), "pages")).toBe("from: 1\nto: 3");
    expect(value(input({ ws: ["a", "b"] }), "ws")).toBe("- a\n- b");
    expect(value(input({ max_chars: 1200, deep: true, none: null }), "max_chars")).toBe("1200");
  });

  test("a value past the line bound is clipped there and says so", () => {
    const command = Array.from({ length: 30 }, (_, at) => `echo ${at}`).join("\n");
    const argument = toolArguments(input({ command })).args[0];

    expect(argument?.value.split("\n")).toHaveLength(20);
    expect(argument?.value.endsWith("echo 19")).toBe(true);
    expect(argument?.cut).toBe(true);
  });

  test("a value past the character bound is clipped there and says so", () => {
    const argument = toolArguments(input({ prompt: KO.line_267.repeat(2000) })).args[0];

    expect(argument?.value).toHaveLength(1500);
    expect(argument?.cut).toBe(true);
  });

  test("a value under both bounds stands whole and is not marked", () => {
    const argument = toolArguments(input({ command: "bun test" })).args[0];

    expect(argument).toEqual({ name: "command", value: "bun test", block: false, cut: false });
  });

  test("a line the writer cut yields what it can, with its newlines kept, and says it is short", () => {
    const cut = KO.line_280;
    const { args, whole } = toolArguments(cut);

    expect(whole).toBe(false);
    expect(args.map((argument) => argument.name)).toEqual(["description", "script"]);
    expect(args[1]?.value).toBe("export const meta = {\n  name: 'review-changes',");
  });

  test("a backslash of the value's own is read as one, not as the mark of a line break", () => {
    // The cut line is where the escapes are read by hand, and a value carrying a backslash
    // before an n — a Windows path, a regexp, a shell escape — is the case that tells whether
    // they are read one pass or one mark at a time.
    // The stored line, as the archive holds it: a pattern of a backslash, an n, a tab and ab,
    // written out as JSON and cut before its closing quote.
    const cut = '{"pattern":"\\\\n\\tab';

    expect(toolArguments(cut).args[0]?.value).toBe("\\n\tab");
    // And the row's own line still levels the tab into a space, because levelling is the line's
    // own doing and not the reader's.
    expect(toolCall("Grep", cut).head).toBe("\\n ab");
  });

  test("a line that survived whole says so", () => {
    expect(toolArguments(input({ command: "bun test" })).whole).toBe(true);
  });

  test("a call sent with no arguments has nothing to draw", () => {
    expect(toolArguments("{}")).toEqual({ args: [], whole: true });
    expect(toolArguments("   ")).toEqual({ args: [], whole: true });
  });

  test("a stored text that is no object stands whole under no name", () => {
    expect(toolArguments(KO.line_312).args).toEqual([
      { name: "", value: KO.line_313, block: false, cut: false }
    ]);
    expect(toolArguments("[1, 2]").args[0]?.value).toBe("- 1\n- 2");
    expect(toolArguments("not json at all")).toEqual({
      args: [{ name: "", value: "not json at all", block: false, cut: false }],
      whole: false
    });
  });
});

describe("what a result shows before it is opened", () => {
  test("its first line with something in it, and how long the whole is", () => {
    expect(resultPreview(KO.line_325)).toEqual({ head: KO.line_325_2, lines: 5 });
    expect(resultPreview(KO.line_326)).toEqual({ head: KO.line_326, lines: 1 });
    expect(resultPreview("")).toEqual({ head: "", lines: 1 });
  });

  test("a result that ends where its last line ends is counted as it reads", () => {
    // Command output and file reads end with a newline; that ending is not another line.
    expect(resultPreview("abc\n")).toEqual({ head: "abc", lines: 1 });
    expect(resultPreview(KO.line_333)).toEqual({ head: KO.line_333_2, lines: 2 });
  });
});

// A pane program's progress records are no line of the log: they mark the call they speak of and feed the work
// view's head (docs/web.md, 「Agent screen」).
describe("a pane program's progress records", () => {
  const progress = (id: number, record: Record<string, unknown>) => line({ id, kind: "progress", run: "job-1", text: JSON.stringify({ kind: "progress", ...record }) });

  test("stand as no row, and spin a call until its result comes back", () => {
    const going = buildLog([
      progress(1, { phase: "tool", state: "in_progress", tool: "bash", toolCallId: "c1" }),
      line({ id: 2, kind: "tool", run: "job-1", name: "bash", ref: "c1", text: '{"command":"ls"}' }),
      progress(3, { phase: "thinking", tool: null })
    ]);

    expect(going.map((row) => row.key)).toEqual(["2"]);
    expect(going[0]?.running).toBe(true);

    const settled = buildLog([
      progress(1, { phase: "tool", state: "in_progress", tool: "bash", toolCallId: "c1" }),
      line({ id: 2, kind: "tool", run: "job-1", name: "bash", ref: "c1", text: '{"command":"ls"}' }),
      progress(3, { phase: "tool", state: "completed", tool: "tool", toolCallId: "c1", resultBytes: 9 }),
      line({ id: 4, kind: "tool-result", run: "job-1", ref: "c1", text: "completed in 5 ms, 9 bytes", state: "succeeded" })
    ]);

    expect(settled.map((row) => row.key)).toEqual(["2"]);
    expect(settled[0]?.running).toBe(false);
  });

  test("give the head the calls that settled, the newest usage and how full the session stands", () => {
    const figures = logFigures(
      [
        progress(1, { usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 5 } }),
        line({ id: 2, kind: "tool-result", run: "job-1", ref: "c1" }),
        progress(3, { usage: { inputTokens: 40, outputTokens: 8, cacheReadTokens: 50 } }),
        progress(4, { context: { size: 1000, used: 470 } }),
        line({ id: 5, kind: "tool-result", run: "job-2", ref: "c2" })
      ],
      "job-1"
    );

    expect(figures).toEqual({ calls: 1, usage: { inputTokens: 40, outputTokens: 8, cacheReadTokens: 50 }, context: { size: 1000, used: 470 }, phase: null });
  });

  test("an answer stands as its words, and a kind the console does not know is known as such", () => {
    expect(answerText(JSON.stringify({ kind: "answer", text: "done", model: "x" }))).toBe("done");
    expect(answerText("plain words")).toBe("plain words");
    expect(knownKind("answer")).toBe(true);
    expect(knownKind("heartbeat")).toBe(false);
  });
});

// A view that stands at one run — a job's log opened from its item — reads that run's own lines alone, and opens on its
// newest ones however long the run has gone: reading a job of hours from its start held the view until all of it came.
describe("a log feed scoped to one run", () => {
  function feedOf(pages: AgentLogPage[]): { asked: Record<string, unknown>[] } {
    const asked: Record<string, unknown>[] = [];

    Object.assign(globalThis, {
      ref,
      computed,
      $fetch: async (_path: string, options: { query: Record<string, unknown> }) => {
        asked.push(options.query);

        return pages.shift()!;
      }
    });

    return { asked };
  }

  test("opens on the run's newest lines in one read of the opening size, the rest said to wait above", async () => {
    const { asked } = feedOf([{ lines: [line({ id: 40, kind: "text", run: "job-1" }), line({ id: 42, kind: "text", run: "job-1" })], hasMore: true }]);
    const log = useAgentLog((key) => key, "coder-01", { run: "job-1" });

    await log.load();

    expect(log.lines.value.map((one) => one.id)).toEqual([40, 42]);
    expect(asked).toEqual([{ run: "job-1", limit: AGENT_LOG_OPENING_SIZE }]);
    expect(log.older.value).toBe(true);
    expect(log.newer.value).toBe(false);
    expect(log.loading.value).toBe(false);
  });

  test("reads the run's older lines before the oldest one held, a page at a time, until its start", async () => {
    const { asked } = feedOf([
      { lines: [line({ id: 40, kind: "text", run: "job-1" })], hasMore: true },
      { lines: [line({ id: 10, kind: "start", run: "job-1" }), line({ id: 12, kind: "text", run: "job-1" })], hasMore: false }
    ]);
    const log = useAgentLog((key) => key, "coder-01", { run: "job-1" });

    await log.load();

    expect(await log.loadOlder()).toBe(2);
    expect(log.lines.value.map((one) => one.id)).toEqual([10, 12, 40]);
    expect(asked[1]).toEqual({ before: 40, run: "job-1", limit: AGENT_LOG_PAGE_SIZE });
    expect(log.older.value).toBe(false);
    expect(await log.loadOlder()).toBe(0);
  });

  test("follows the run after the newest line held", async () => {
    const { asked } = feedOf([
      { lines: [line({ id: 40, kind: "text", run: "job-1" })], hasMore: false },
      { lines: [line({ id: 44, kind: "text", run: "job-1" })], hasMore: false }
    ]);
    const log = useAgentLog((key) => key, "coder-01", { run: "job-1" });

    await log.load();

    expect(await log.follow()).toBe(1);
    expect(asked[1]).toEqual({ after: 40, run: "job-1", limit: AGENT_LOG_PAGE_SIZE });
  });

  test("a feed opened at a run's head asks for that run from its start", async () => {
    const { asked } = feedOf([{ lines: [line({ id: 10, kind: "start", run: "job-1" })], hasMore: true }]);
    const log = useAgentLog((key) => key, "coder-01", { run: "job-1" });

    // The view stands the reader at the page's first line.
    expect(await log.loadAt({ run: "job-1" })).toBe(10);
    expect(asked).toEqual([{ run: "job-1", after: 0, limit: AGENT_LOG_PAGE_SIZE }]);
    expect(log.older.value).toBe(false);
    expect(log.newer.value).toBe(true);
  });
});

// A console route that keeps a log of its own, a subagent's, is read and followed in the agent log's place, until a
// page says it ended.
describe("a feed reading a source", () => {
  test("asks the source's path, follows after the last line held, and keeps its lines once a page says it ended", async () => {
    const asked: { path: string; query: Record<string, unknown> }[] = [];
    const pages: AgentLogPage[] = [
      { lines: [line({ id: 1, kind: "text" })], hasMore: false },
      { lines: [line({ id: 2, kind: "text" })], hasMore: false },
      { lines: [], hasMore: false, ended: true }
    ];

    Object.assign(globalThis, {
      ref,
      computed,
      $fetch: async (path: string, options: { query: Record<string, unknown> }) => {
        asked.push({ path, query: options.query });

        return pages.shift()!;
      }
    });

    const source = "/api/rooms/42/background/background-work%3Aa1/log";
    const log = useAgentLog((key) => key, "agent-a", { run: "job-1", source });

    await log.load();

    expect(await log.follow()).toBe(1);
    expect(log.ended.value).toBe(false);
    expect(await log.follow()).toBe(0);
    expect(asked).toEqual([
      { path: source, query: { limit: AGENT_LOG_OPENING_SIZE } },
      { path: source, query: { after: 1, limit: AGENT_LOG_PAGE_SIZE } },
      { path: source, query: { after: 2, limit: AGENT_LOG_PAGE_SIZE } }
    ]);
    expect(log.ended.value).toBe(true);
    expect(log.lines.value.map((one) => one.id)).toEqual([1, 2]);
  });
});

// The whole log opens on as many of its newest lines as fill a screen, so it stands at its end at once; the older
// ones come a full page at a time as the reader scrolls up.
describe("a whole agent log opening at its end", () => {
  test("asks for the opening size first and a full page for each older read", async () => {
    const asked: Record<string, unknown>[] = [];
    const pages: AgentLogPage[] = [
      { lines: [line({ id: 20, kind: "text", run: "a" })], hasMore: true },
      { lines: [line({ id: 19, kind: "text", run: "a" })], hasMore: false }
    ];

    Object.assign(globalThis, {
      ref,
      computed,
      $fetch: async (_path: string, options: { query: Record<string, unknown> }) => {
        asked.push(options.query);

        return pages.shift()!;
      }
    });

    const log = useAgentLog((key) => key, "coder-01");

    await log.load();
    await log.loadOlder();

    expect(asked.map((query) => query.limit)).toEqual([AGENT_LOG_OPENING_SIZE, AGENT_LOG_PAGE_SIZE]);
    expect(AGENT_LOG_OPENING_SIZE).toBeLessThan(AGENT_LOG_PAGE_SIZE);
  });
});

// One stage's log stands that stage's lines of the job and opens the way the job's whole log does: on their newest
// page, in one read, then a page at a time upward (docs/web.md, 「The work view」). Which lines are a stage's is the
// agency's own stamp on each; the feed's part is that every read it makes asks for that stage.
describe("a feed standing one stage of a job", () => {
  test("asks for the stage on every read: the newest page first, then above it and after it", async () => {
    const reads: { path: string; query: Record<string, unknown> }[] = [];
    const pages: AgentLogPage[] = [
      { lines: [line({ id: 24, kind: "text", run: "job-77" })], hasMore: true },
      { lines: [line({ id: 21, kind: "text", run: "job-77" })], hasMore: false },
      { lines: [line({ id: 30, kind: "text", run: "job-77" })], hasMore: false }
    ];

    Object.assign(globalThis, {
      ref,
      computed,
      $fetch: async (path: string, options: { query: Record<string, unknown> }) => {
        reads.push({ path, query: options.query });

        return pages.shift()!;
      }
    });

    const log = useAgentLog((key) => key, "coder-01", { job: 77, stage: 2 });

    await log.load();
    await log.loadOlder();
    await log.follow();

    // Nothing of a run's name reaches the read, which is the job's, whatever send of it the ledger has lost.
    expect(reads).toEqual([
      { path: "/api/jobs/77/log", query: { stage: 2, limit: AGENT_LOG_OPENING_SIZE } },
      { path: "/api/jobs/77/log", query: { before: 24, stage: 2, limit: AGENT_LOG_PAGE_SIZE } },
      { path: "/api/jobs/77/log", query: { after: 24, stage: 2, limit: AGENT_LOG_PAGE_SIZE } }
    ]);
    expect(log.lines.value.map((one) => one.id)).toEqual([21, 24, 30]);
  });
});

// What a screen's place in a log asks the read for (docs/web.md, 「Where the log comes from」): the job, the run,
// or the moment, and the stage a screen standing at one stage of a job is held to.
describe("the scope a place names", () => {
  test("is the job alone, and the stage beside it where the place names one", () => {
    expect(scopeOfPlace({ job: 12 }, null)).toEqual({ job: 12 });
    expect(scopeOfPlace({ job: 12, stage: null }, null)).toEqual({ job: 12 });
    expect(scopeOfPlace({ job: 12, stage: 2 }, null)).toEqual({ job: 12, stage: 2 });
  });

  test("names no job, and keeps the run the view stands at, for every other place", () => {
    expect(scopeOfPlace({ run: "unit-a" }, "unit-a")).toEqual({ run: "unit-a" });
    expect(scopeOfPlace({ at: 5_000, chat: 7 }, null)).toEqual({ run: null });
    expect(scopeOfPlace(null, "unit-a")).toEqual({ run: "unit-a" });
  });
});
