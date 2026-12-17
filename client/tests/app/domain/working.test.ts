import { beforeEach, describe, expect, test } from "bun:test";
import { catalogueEntry, catalogueRow } from "../../support/catalogue";
import { DEPLOYED_CHAT_AGENT } from "../../support/chat-agent";

import { wording } from "../../../apps/web/shared/wording";

import { holdCatalogue } from "../../../apps/web/app/domain/agents";
import { brainActions, listeningLines, outcomeLine, subjectOf, runActions, speakerName, roundSaid, windowClockLines } from "../../../apps/web/app/domain/working";

import type { AgentLogLine, AgentSummary, RunAction, RunProgress, SaidLine } from "../../../apps/web/shared/types";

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


describe("what the room says the answering agent is doing", () => {
  test("listening reads by its own keys, under the name the round's line wears, with the window's time left turning", () => {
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

  test("another supervisor's turn wears the label the agents table gives it, never the registration name the turn carries", () => {
    holdCatalogue([catalogued("agent-c", "chat", "Agent C")]);

    expect(speakerName(wording, { id: 11, name: "agent-c" })).toBe("Agent C");
  });

  test("another supervisor the agents table has no label for is named by its registration, and the chat agent by the catalogue's label for it", () => {
    expect(speakerName(wording, { id: 11, name: KO.line_154 })).toBe(KO.line_154);
    // The label the deployment gives the chat agent stands for it only while the catalogue holds no session serving
    // every room.
    expect(speakerName(wording, undefined)).toBe(DEPLOYED_CHAT_AGENT.label);

    holdCatalogue([catalogued("agent-c", "room", KO.line_158), catalogued("agent-b", "chat", KO.line_158_2)]);

    expect(speakerName(wording, undefined)).toBe(KO.line_160);
  });

  test("a round that left no answer names the agent whose round it was", () => {
    expect(outcomeLine(wording, { key: "room.status.outcome_run_failed", speaker: { id: 11, name: KO.line_164 } })).toBe(wording("room.status.outcome_run_failed", { name: KO.line_164 }));
    expect(outcomeLine(wording, { key: "room.status.outcome_waited" })).toBe(wording("room.status.outcome_waited", { subject: subjectOf(wording, DEPLOYED_CHAT_AGENT.label) }));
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
    const actions = runActions([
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
    const failed = runActions([
      line({ kind: "tool", name: "Bash", ref: "t2", text: '{"command":"ls"}' }),
      line({ kind: "tool-result", ref: "t2", state: "failed", text: KO.line_454 }),
      // A result whose call is not on this page belongs to nothing here.
      line({ kind: "tool-result", ref: "gone", state: "succeeded", text: KO.line_456 })
    ]);

    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ name: "Bash", state: "failed" });
  });

  test("a call still without its result stands as one still out", () => {
    expect(runActions([line({ kind: "tool", name: "Bash", ref: "t3", text: "{}" })])[0]?.state).toBeNull();
  });
});

// What the room's reasoning block reads off a round's picture: the lines the round wrote as it worked, at
// whatever stage it is, with nothing of the answer's draft among them.
describe("what a round says of itself while it works", () => {
  const progress = (over: Partial<RunProgress> = {}): RunProgress => ({
    phase: "thinking",
    tool: null,
    thinkingTokens: null,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens: null,
    actions: [],
    droppedActions: 0,
    droppedContext: 0,
    ...over
  });

  const said = (texts: string[]): SaidLine[] => texts.map((text, at) => ({ text, before: at }));

  test("are the lines the round wrote, in the order it wrote them", () => {
    expect(roundSaid(progress({ said: said(["Reading the plan first.", "Checking the second step.", "Listing the folder."]) }))).toEqual([
      "Reading the plan first.",
      "Checking the second step.",
      "Listing the folder."
    ]);
  });

  test("are blank lines and drafts of the answer left out whole, and a here-document opening kept", () => {
    expect(
      roundSaid(
        progress({
          said: said([
            "Reading the plan first.",
            "   ",
            "",
            "<<SEND>>",
            "Now the answer. <<SKIP: the person is still typing>>",
            "<<WAIT>>",
            "<<REFUSE>>",
            "Reading with cat <<EOF is no mark.",
            "Done."
          ])
        })
      )
    ).toEqual(["Reading the plan first.", "Reading with cat <<EOF is no mark.", "Done."]);
  });

  test("stands the same at a tool or writing, where the lines come from", () => {
    const lines = said(["Reading the plan first."]);

    expect(roundSaid(progress({ phase: "tool", tool: "Read", said: lines }))).toEqual(["Reading the plan first."]);
    expect(roundSaid(progress({ phase: "writing", said: lines }))).toEqual(["Reading the plan first."]);
  });

  test("is nothing where the round has written none", () => {
    expect(roundSaid(progress({ phase: "waiting" }))).toEqual([]);
    expect(roundSaid(progress())).toEqual([]);
    expect(roundSaid(progress({ said: [] }))).toEqual([]);
    expect(roundSaid(null)).toEqual([]);
  });
});

describe("what a round read from the brain", () => {
  test("is the documents it was handed and its calls to the brain's reading tools, by any road's name", () => {
    const actions: RunAction[] = [
      { kind: "context", name: "doc-a", text: "doc-a", state: "attached" },
      { kind: "tool", name: "mcp__bmo__brain_recall", tool: { name: "brain_recall", icon: null }, text: "{}", state: "succeeded" },
      { kind: "tool", name: "bmo/brain_list", tool: null, text: "{}", state: null },
      { kind: "tool", name: "bash", tool: { name: "bash", icon: null }, text: "{}", state: "succeeded" },
      { kind: "tool", name: "shell", tool: { name: "shell", icon: null }, text: JSON.stringify({ command: "bmo use bmo/brain_similar --json '{}'" }), state: "succeeded" }
    ];

    expect(brainActions(actions).map((action) => action.name)).toEqual(["doc-a", "mcp__bmo__brain_recall", "bmo/brain_list", "shell"]);
  });
});
