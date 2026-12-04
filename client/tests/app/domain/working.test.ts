import { beforeEach, describe, expect, test } from "bun:test";
import { catalogueEntry, catalogueRow } from "../../support/catalogue";

import { wording } from "../../../apps/web/shared/wording";

import { holdCatalogue } from "../../../apps/web/app/domain/agents";
import { GENERIC_TOOL_ICON } from "../../../apps/web/app/domain/log";
import { actionLook, brainActions, listeningLines, windowClockLines, outcomeLine, phaseLook, progressLines, receivedLine, saidLines, subjectOf, THINKING_STREAM, thinkingBlock, thinkingGroup, thinkingResumeFrom, thinkingShown, lastAction, stateLine, turnActions, turnName } from "../../../apps/web/app/domain/working";

import type { AgentLogLine, AgentSummary, RunProgress, TurnAction } from "../../../apps/web/shared/types";
import type { RunState } from "../../../apps/web/app/domain/events";

import KO from "../../fixtures/app/domain/working.test.ko.json";

// Every screen reads an agent's name out of the catalogue the archive answered with, so a test
// about a name puts that list in hand the way the app does.
function catalogued(name: string, kind: string, label: string): AgentSummary {
  const icon = "i-material-symbols-radio-button-checked-outline";

  if (kind === "chat" || kind === "room") return { ...catalogueRow(name, kind, label), icon };

  return catalogueEntry(name, kind === "worker" ? "repository" : "role", label, { icon });
}

beforeEach(() =>
  holdCatalogue([
    catalogued("content-judge", "gate", KO.line_49),
    catalogued("search", "runner", KO.line_50),
    catalogued("browse", "runner", KO.line_51),
    catalogued("digest", "editor", KO.line_52),
    catalogued("people-digest", "editor", KO.line_53),
    catalogued("worker", "worker", KO.line_54)
  ])
);


function progress(over: Partial<RunProgress> = {}): RunProgress {
  return { phase: "thinking", tool: null, thinkingTokens: null, contextTokens: null, cacheReadTokens: null, requestId: null, spent: null, writtenTokens: null, actions: [], droppedActions: 0, droppedContext: 0, ...over };
}

describe("what the room says the answering agent is doing", () => {
  test("listening reads by its own keys, under the name the turn's line wears, with the window's time left turning", () => {
    expect(listeningLines(wording, "Bob", 161)).toEqual({
      enabled: wording("room.status.chat_enabled"),
      state: wording("room.status.agent_listening", { subject: subjectOf(wording, "Bob") }),
      left: { keypath: "room.status.listening_left", figures: { time: { value: 161, text: "2:41" } } }
    });
    expect(listeningLines(wording, "Bob", 161).state).toContain("Bob");
    expect(listeningLines(wording, "Bob", -2).left.figures.time).toEqual({ value: 0, text: "0:00" });
    expect(wording("room.status.listening_left", { time: "2:41" })).toContain("2:41");
  });

  // The top bar says the same window's time left while it is open: that the chat agent listens, and the time
  // left as a timer reads it, never below nought.
  test("the top bar's clock says who listens and how long is left", () => {
    expect(windowClockLines(wording, "Bob", 161)).toEqual({
      state: wording("room.status.agent_listening", { subject: subjectOf(wording, "Bob") }),
      left: { keypath: "room.status.window_left", figures: { time: { value: 161, text: "2:41" } } }
    });
    expect(windowClockLines(wording, "Bob", -5).left.figures.time).toEqual({ value: 0, text: "0:00" });
    expect(wording("room.status.window_left", { time: "2:41" })).toContain("2:41");
  });

  test("thinking, writing and working a tool read differently", () => {
    expect(phaseLook(wording, KO.line_100, progress({ phase: "thinking" }))).toEqual({ label: wording("room.status.agent_thinking", { subject: KO.line_100_2 }) });
    expect(phaseLook(wording, KO.line_101, progress({ phase: "writing" }))).toEqual({ label: wording("room.status.agent_writing", { subject: KO.line_101_2 }) });

    // The line names the tool whether or not the stack below it already stands that call.
    const called = progress({
      phase: "tool",
      tool: "Bash",
      actions: [{ kind: "tool", name: "Bash", text: '{"command":"ls"}', state: null }]
    });

    expect(phaseLook(wording, KO.line_110, called)).toEqual({ label: KO.line_110_2 });
  });

  test("the state line says what the turn is at, and that it only thinks where the detail names nothing", () => {
    expect(stateLine(wording, null)).toBe(wording("room.status.step_thinking"));
    expect(stateLine(wording, progress({ phase: "thinking" }))).toBe(wording("room.status.step_thinking"));
    expect(stateLine(wording, progress({ phase: "writing" }))).toBe(wording("room.status.step_writing"));
    expect(stateLine(wording, progress({ phase: "tool", tool: null }))).toBe(wording("room.status.step_tool"));
  });

  test("the last call is the newest the picture carries, and none where it carries none", () => {
    const first = { kind: "tool" as const, name: "Read", text: "a.md", state: null };
    const second = { kind: "tool" as const, name: "Bash", text: "ls", state: null };

    expect(lastAction(null)).toBeNull();
    expect(lastAction(progress({ actions: [] }))).toBeNull();
    expect(lastAction(progress({ actions: [first, second] }))).toEqual(second);
  });

  test("the tool is named in the word a person calls it by, never in the program's own", () => {
    expect(phaseLook(wording, KO.line_114, progress({ phase: "tool", tool: "Read" }))).toEqual({ label: KO.line_114_2 });
    expect(phaseLook(wording, KO.line_115, progress({ phase: "tool", tool: "mcp__web__web_search" }))).toEqual({ label: KO.line_115_2 });
    // A tool the vocabulary does not carry stands under the name it came with rather than unnamed.
    expect(phaseLook(wording, KO.line_117, progress({ phase: "tool", tool: "Brandnew" }))).toEqual({ label: KO.line_117_2 });
  });

  // Another supervisor whose engine a Job holds waits for that Job, and the line says which item's it is
  // (the agency's docs/supervisors.md, 「The engine it shares」).
  test("a turn waiting for its engine names the item whose Job holds it", () => {
    expect(phaseLook(wording, KO.line_123, progress({ phase: "waiting", waitingFor: { jobId: 5, todoId: 1099 } })))
      .toEqual({ label: wording("room.status.agent_waiting_engine_item", { subject: KO.line_124, item: "1099" }) });
    expect(phaseLook(wording, KO.line_125, progress({ phase: "waiting", waitingFor: { jobId: 5, todoId: null } })))
      .toEqual({ label: wording("room.status.agent_waiting_engine", { subject: KO.line_126 }) });
  });

  // The agency holding a turn's program back names why in its own code, which the line says in the console's one
  // set of words for it, whatever the turn was at; a code with no words leaves the line saying what the turn is at.
  test("a turn the model server holds back says the server's limit was reached, and nothing else", () => {
    const held = progress({ phase: "waiting", waitingOn: "server-concurrency" });

    expect(phaseLook(wording, KO.line_125, held)).toEqual({ label: wording("todo.label.standing_server") });
    expect(stateLine(wording, held, null)).toBe(wording("todo.label.standing_server"));
    expect(phaseLook(wording, KO.line_125, progress({ phase: "tool", tool: "Read", waitingOn: "server-concurrency" })))
      .toEqual({ label: wording("todo.label.standing_server") });
    expect(phaseLook(wording, KO.line_114, progress({ phase: "tool", tool: "Read", waitingOn: "card" }))).toEqual({ label: KO.line_114_2 });
  });

  test("a phase the stream gave no tool name to says the tool without naming it", () => {
    expect(phaseLook(wording, KO.line_130, progress({ phase: "tool", tool: null }))).toEqual({ label: KO.line_130_2 });
  });

  test("nothing of a call's arguments can reach the line, since only the name is read", () => {
    const secret = progress({
      phase: "tool",
      tool: "Bash",
      actions: [{ kind: "tool", name: "Bash", text: '{"command":"login --password hunter2"}', state: null }]
    });

    expect(phaseLook(wording, KO.line_140, secret).label).toBe(KO.line_140_2);
    expect(phaseLook(wording, KO.line_141, secret).label).not.toContain("hunter2");
  });

  test("a run that has said nothing yet is thinking, which is where every run begins", () => {
    expect(phaseLook(wording, KO.line_145, null)).toEqual({ label: wording("room.status.agent_thinking", { subject: KO.line_145_2 }) });
  });

  test("the line names whoever the row is the turn of, with the particle its name asks for", () => {
    expect(phaseLook(wording, KO.line_149, progress({ phase: "thinking" }))).toEqual({ label: wording("room.status.agent_thinking", { subject: KO.line_149_2 }) });
    expect(phaseLook(wording, KO.line_150, progress({ phase: "writing" }))).toEqual({ label: wording("room.status.agent_writing", { subject: KO.line_150_2 }) });
  });

  test("another supervisor's turn wears the label the agents table gives it, never the registration name the turn carries", () => {
    holdCatalogue([catalogued("agent-c", "chat", "Agent C")]);

    expect(turnName(wording, { id: 11, name: "agent-c" })).toBe("Agent C");
  });

  test("another supervisor the agents table has no label for is named by its registration, and the chat agent by the catalogue's label for it", () => {
    expect(turnName(wording, { id: 11, name: KO.line_154 })).toBe(KO.line_154);
    // The pack's word stands for the chat agent only while the catalogue holds no session serving every room.
    expect(turnName(wording, undefined)).toBe(KO.line_156);

    holdCatalogue([catalogued("agent-c", "room", KO.line_158), catalogued("agent-b", "chat", KO.line_158_2)]);

    expect(turnName(wording, undefined)).toBe(KO.line_160);
  });

  test("a turn that left no answer names the agent whose turn it was", () => {
    expect(outcomeLine(wording, { key: "room.status.outcome_run_failed", speaker: { id: 11, name: KO.line_164 } })).toBe(wording("room.status.outcome_run_failed", { name: KO.line_164 }));
    expect(outcomeLine(wording, { key: "room.status.outcome_waited" })).toBe(wording("room.status.outcome_waited", { subject: KO.line_165 }));
  });
});

describe("what the room says the turn was handed", () => {
  test("the room's own messages, the bot's own quiet instructions, or both together", () => {
    const said = (messages: number, instructions: number): string => {
      const line = receivedLine({ messages, instructions });

      return line === null ? "" : wording(line.keypath, line.figures);
    };

    expect(said(3, 0)).toBe(wording("room.status.received_messages", { messages: "3" }));
    expect(said(0, 1)).toBe(wording("room.status.received_instructions", { instructions: "1" }));
    expect(said(2, 1)).toBe(KO.line_179);
  });

  test("a turn that took neither says nothing at all, rather than a row of noughts", () => {
    expect(receivedLine({ messages: 0, instructions: 0 })).toBeNull();
  });

  test("a turn the bot has said nothing about is not worked out from anything else", () => {
    expect(receivedLine(null)).toBeNull();
  });
});

describe("what one action of a running turn reads as", () => {
  const action = (over: Partial<TurnAction> = {}): TurnAction => ({ kind: "tool", name: "Bash", text: "{}", state: null, ...over });

  test("something the turn was handed wears its own sort and names the piece", () => {
    expect(actionLook(wording, action({ kind: "context", name: "person", text: "people/42/sheet.md", state: null }))).toEqual({
      look: { label: KO.line_349, color: "success", words: false },
      chip: null,
      text: "people/42/sheet.md",
      failed: false,
      mark: null
    });
  });

  test("a reference document says whether it was read on this turn or was already in the session", () => {
    expect(actionLook(wording, action({ kind: "context", name: "knowledge", text: "knowledge/a.md", state: "attached" })).mark).toEqual({
      icon: "i-material-symbols-fiber-new-outline",
      color: "primary",
      label: KO.line_361
    });
    expect(actionLook(wording, action({ kind: "context", name: "person", text: "people/42/sheet.md", state: "held" })).mark?.label).toBe(wording("agents.label.context_held"));
    expect(actionLook(wording, action({ kind: "tool", state: "succeeded" })).mark).toBeNull();
  });

  // A call wears its tool's own name as its chip, the way the agent's page shows it: `Bash` for a
  // shell call, an MCP tool's own name without its server, and the icon the tool declares.
  test("a call wears its tool's own name as its chip and says what the call was about", () => {
    expect(actionLook(wording, action({ name: "Read", text: '{"file_path":"/repo/src/todo.ts"}' }))).toMatchObject({
      chip: { label: "Read", icon: GENERIC_TOOL_ICON },
      text: "/repo/src/todo.ts"
    });
    expect(actionLook(wording, action({ name: "Bash", text: '{"command":"bun test"}' }))).toMatchObject({ chip: { label: "Bash" }, text: "bun test" });
    expect(actionLook(wording, action({ name: "mcp__web__web_search", text: KO.line_375 }))).toMatchObject({
      chip: { label: "web_search", icon: GENERIC_TOOL_ICON },
      text: KO.line_377
    });
    // A call read off the live picture wears the icon its tool declares; one read off the log, the tool its line says.
    const icons = new Map([["memory_add", "material-symbols:cognition-2-outline-sharp"]]);

    expect(actionLook(wording, action({ name: "mcp__bmo__memory_add", text: KO.line_382 }), icons).chip).toEqual({
      label: "memory_add",
      icon: "material-symbols:cognition-2-outline-sharp"
    });
    expect(actionLook(wording, action({ name: "mcp__other__memory_add", text: "{}" }), icons).chip?.icon).toBe(GENERIC_TOOL_ICON);
    expect(
      actionLook(wording, action({ name: "mcp__bmo__memory_list", tool: { name: "memory_list", icon: "material-symbols:cognition-2-outline-sharp" } })).chip
    ).toEqual({ label: "memory_list", icon: "material-symbols:cognition-2-outline-sharp" });
    expect(actionLook(wording, action({ name: null, text: "{}" })).chip).toBeNull();
  });

  test("a call that came back a failure is marked, and one still out is not", () => {
    expect(actionLook(wording, action({ state: "failed" })).failed).toBe(true);
    expect(actionLook(wording, action({ state: "succeeded" })).failed).toBe(false);
    expect(actionLook(wording, action({ state: null })).failed).toBe(false);
  });

  test("a masked value reaches the block masked, since the block shows what was recorded", () => {
    const masked = actionLook(wording, action({ text: KO.line_400 }));

    expect(masked.text).toBe(KO.line_402);
  });

  test("arguments the screen can make nothing of still stand as they were sent", () => {
    expect(actionLook(wording, action({ name: "Bash", text: "{}" })).text).toBe("{}");
  });
});

describe("what a finished turn did, read back out of its run", () => {
  const line = (over: Partial<AgentLogLine> & Pick<AgentLogLine, "kind">): AgentLogLine => ({
    id: 1,
    agent: "agent-b",
    run: "chat:-1003:1789751065738:1",
    chatId: -1003,
    at: 100,
    name: null,
    tool: null,
    parent: null,
    ref: null,
    state: null,
    truncated: false,
    text: "",
    patches: [],
    patchesMore: 0,
    ...over
  });

  test("is what it was handed and what it called, in the order the run wrote them", () => {
    const actions = turnActions([
      line({ kind: "start", text: "claude-opus-5" }),
      line({ kind: "prompt", text: KO.line_432 }),
      line({ kind: "context", name: "room", text: "chat -1003" }),
      line({ kind: "context", name: "person", text: "people/42/sheet.md", state: "held" }),
      line({ kind: "context", name: "knowledge", text: "knowledge/a.md", state: "attached" }),
      line({ kind: "thinking", text: KO.line_436 }),
      line({ kind: "tool", name: "Read", ref: "t1", text: '{"file_path":"/repo/a.ts"}' }),
      line({ kind: "tool-result", ref: "t1", state: "succeeded", text: KO.line_438 }),
      line({ kind: "text", text: KO.line_439 }),
      line({ kind: "end", text: "done" })
    ]);

    expect(actions).toEqual([
      { kind: "context", name: "room", tool: null, text: "chat -1003", state: null },
      { kind: "context", name: "person", tool: null, text: "people/42/sheet.md", state: "held" },
      { kind: "context", name: "knowledge", tool: null, text: "knowledge/a.md", state: "attached" },
      { kind: "tool", name: "Read", tool: null, text: '{"file_path":"/repo/a.ts"}', state: "succeeded" }
    ]);
  });

  test("a result is how its call ended, and never a line of its own", () => {
    const failed = turnActions([
      line({ kind: "tool", name: "Bash", ref: "t2", text: '{"command":"ls"}' }),
      line({ kind: "tool-result", ref: "t2", state: "failed", text: KO.line_454 }),
      // A result whose call is not on this page belongs to nothing here.
      line({ kind: "tool-result", ref: "gone", state: "succeeded", text: KO.line_456 })
    ]);

    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ name: "Bash", state: "failed" });
  });

  test("a call still without its result stands as one still out", () => {
    expect(turnActions([line({ kind: "tool", name: "Bash", ref: "t3", text: "{}" })])[0]?.state).toBeNull();
  });

  test("its progress lines are the text a call of the same run follows, never the run's last text or a branch's", () => {
    const other = "chat:-1003:1789751065738:2";
    const said = progressLines([
      line({ id: 1, kind: "thinking", text: "weighing it" }),
      line({ id: 2, kind: "text", text: "Reading the plan first." }),
      line({ id: 3, kind: "tool", name: "Read", ref: "t1", text: "{}" }),
      line({ id: 4, kind: "text", text: "A branch's words.", parent: "t9" }),
      line({ id: 5, kind: "tool", name: "Bash", ref: "t8", text: "{}", parent: "t9" }),
      line({ id: 6, kind: "text", text: "API Error: overloaded", state: "failed" }),
      line({ id: 7, kind: "text", text: "Checking the second step." }),
      line({ id: 8, kind: "tool", name: "Bash", ref: "t2", text: "{}" }),
      line({ id: 9, kind: "text", text: "Both steps are done." }),
      // Another run's text a call of its own follows is that run's line; its last text is its notes.
      line({ id: 10, kind: "text", run: other, text: "Looking at the notes." }),
      line({ id: 11, kind: "tool", run: other, name: "Read", ref: "t3", text: "{}" }),
      line({ id: 12, kind: "text", run: other, text: "The notes say two steps." })
    ]);

    expect(said.map((one) => one.id)).toEqual([2, 7, 10]);
  });

  test("what a run wrote before words handed over opened its next turn is that turn's answer, never a line", () => {
    const said = progressLines([
      line({ id: 1, kind: "text", text: "<<SEND>> the reply written first" }),
      line({ id: 2, kind: "prompt", name: "word", text: "MORE FOR THIS TURN." }),
      line({ id: 3, kind: "text", text: "Looking at the job." }),
      line({ id: 4, kind: "tool", name: "Bash", ref: "t1", text: "{}" }),
      line({ id: 5, kind: "text", text: "<<SKIP: the job passed>>" }),
      line({ id: 6, kind: "prompt", text: "REVIEW ROUND." }),
      line({ id: 7, kind: "tool", name: "Read", ref: "t2", text: "{}" })
    ]);

    expect(said.map((one) => one.id)).toEqual([3]);
  });

  // docs/web.md, 「Nothing of the answer stands before it is sent」.
  test("a text holding an answer mark is a draft of the message, never a line, though a call of its run follows it", () => {
    const said = progressLines([
      line({ id: 1, kind: "text", text: "<<SEND>> **A draft** of the reply" }),
      line({ id: 2, kind: "tool", name: "assign_worker", ref: "t1", text: "{}" }),
      line({ id: 3, kind: "text", text: "Writing it out with cat <<EOF first." }),
      line({ id: 4, kind: "tool", name: "Bash", ref: "t2", text: "{}" }),
      line({ id: 5, kind: "text", text: "Done.\n<<REPLY #41>> the reply" }),
      line({ id: 6, kind: "tool", name: "Read", ref: "t3", text: "{}" }),
      line({ id: 7, kind: "text", text: "<<SKIP: the job passed its check and nothing new was sa…" }),
      line({ id: 8, kind: "tool", name: "Read", ref: "t4", text: "{}" })
    ]);

    expect(said.map((one) => one.id)).toEqual([3]);
  });
});

describe("what a running turn has written as it works", () => {
  const progress = (said: RunProgress["said"]): RunProgress => ({
    phase: "tool",
    tool: "Bash",
    thinkingTokens: null,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens: null,
    actions: [],
    droppedActions: 0,
    droppedContext: 0,
    ...(said === undefined ? {} : { said })
  });

  test("the picture's last thinking block stands as it was written, and none where the picture carries none", () => {
    expect(thinkingBlock({ ...progress([]), thinking: "\n weighing the plan\nthen the second step \n" })).toBe("weighing the plan\nthen the second step");
    expect(thinkingBlock({ ...progress([]), thinking: "  \n" })).toBeNull();
    expect(thinkingBlock({ ...progress([]), thinking: null })).toBeNull();
    expect(thinkingBlock(progress([]))).toBeNull();
    expect(thinkingBlock(null)).toBeNull();
  });

  test("streams its block in quickly, going on from what it stood of the block before where the new one grows it", () => {
    const { charsPerSecond } = THINKING_STREAM;

    expect(thinkingShown(0, 0, 200)).toBe(0);
    expect(thinkingShown(1_000, 0, 200)).toBe(charsPerSecond > 200 ? 200 : charsPerSecond);
    expect(thinkingShown(100, 0, 200)).toBe(Math.floor(charsPerSecond / 10));
    expect(thinkingShown(100, 150, 200)).toBe(Math.min(200, 150 + Math.floor(charsPerSecond / 10)));
    expect(thinkingShown(3_600_000, 0, 200)).toBe(200);
    // A block no longer than what already stands has nothing more to stream.
    expect(thinkingShown(5_000, 200, 200)).toBe(200);
    expect(thinkingShown(5_000, 10, 4)).toBe(4);

    expect(thinkingResumeFrom("First thought", 5, "First thought, then more")).toBe(5);
    expect(thinkingResumeFrom("First thought", 13, "First thought, then more")).toBe(13);
    expect(thinkingResumeFrom("First thought", 5, "Another block")).toBe(0);
    expect(thinkingResumeFrom("", 0, "Another block")).toBe(0);
  });


  test("is the newest line apart from the few before it, oldest first", () => {
    const said = saidLines(
      progress([
        { text: "Reading the plan first.", before: 0 },
        { text: "Checking the second step.", before: 1 },
        { text: "Listing the folder.", before: 2 }
      ])
    );

    expect(said).toEqual({ earlier: ["Reading the plan first.", "Checking the second step."], newest: "Listing the folder." });
  });

  test("is nothing where the turn has written none, or the bot tells none", () => {
    expect(saidLines(progress([]))).toEqual({ earlier: [], newest: null });
    expect(saidLines(progress(undefined))).toEqual({ earlier: [], newest: null });
    expect(saidLines(null)).toEqual({ earlier: [], newest: null });
  });
});

describe("what a turn read from the brain", () => {
  test("is the documents it was handed and its calls to the brain's reading tools, by any road's name", () => {
    const actions: TurnAction[] = [
      { kind: "context", name: "doc-a", text: "doc-a", state: "attached" },
      { kind: "tool", name: "mcp__bmo__brain_recall", tool: { name: "brain_recall", icon: null }, text: "{}", state: "succeeded" },
      { kind: "tool", name: "bmo/brain_list", tool: null, text: "{}", state: null },
      { kind: "tool", name: "bash", tool: { name: "bash", icon: null }, text: "{}", state: "succeeded" },
      { kind: "tool", name: "shell", tool: { name: "shell", icon: null }, text: JSON.stringify({ command: "bmo use bmo/brain_similar --json '{}'" }), state: "succeeded" }
    ];

    expect(brainActions(actions).map((action) => action.name)).toEqual(["doc-a", "mcp__bmo__brain_recall", "bmo/brain_list", "shell"]);
  });
});

describe("the thinking the room lines up on one line", () => {
  function running(speaker: string | null, thinking: string | null, over: Partial<RunState> = {}): RunState {
    return {
      messageId: null,
      startedAt: 1_788_000_000,
      received: null,
      progress: speaker === null ? null : { ...progress(), thinking },
      ...(speaker === null || speaker === undefined ? {} : { speaker: { id: -1, name: speaker } }),
      ...over
    };
  }

  test("nothing stands where no turn carries a block, and one block stands on its own row", () => {
    expect(thinkingGroup([])).toEqual([]);
    expect(thinkingGroup([running("agent-a", null), running("agent-b", "  \n")])).toEqual([]);
    // One thinking turn is not a line: its preview stands on its row as ever.
    expect(thinkingGroup([running("agent-a", "weighing it")])).toEqual([]);
  });

  test("two and more stand on the line, in the order the room stands the turns, each block trimmed whole", () => {
    const first = running("agent-a", "\n weighing the plan \n");
    const second = running("agent-b", "second thinking");

    const group = thinkingGroup([running(null, null), first, running("agent-c", null), second]);

    expect(group.map((turn) => turn.run)).toEqual([first, second]);
    expect(group.map((turn) => turn.text)).toEqual(["weighing the plan", "second thinking"]);
  });

  test("a block holding a mark of the answer is no thinking to stand, and the listening row thinks nothing", () => {
    // A draft of the message is drawn nowhere (docs/web.md), so it joins no line either — and a room
    // left with one real block is a room of one: no line.
    const draft = running("agent-a", "<<SEND>> the draft");
    const listening = running(null, null, { listening: { closesAt: 1_788_000_060 } });

    expect(thinkingGroup([draft, running("agent-b", "real thinking")])).toEqual([]);
    expect(thinkingGroup([listening, running("agent-a", "one thinks")])).toEqual([]);
    expect(thinkingGroup([listening, running("agent-a", "one"), running("agent-b", "two")]).map((turn) => turn.text)).toEqual(["one", "two"]);
  });
});
