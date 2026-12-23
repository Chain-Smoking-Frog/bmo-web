import { beforeEach, describe, expect, test } from "bun:test";
import { catalogueEntry, catalogueRow } from "../../support/catalogue";
import { DEPLOYED_CHAT_AGENT } from "../../support/chat-agent";

import { wording } from "../../../apps/web/shared/wording";

import { holdCatalogue } from "../../../apps/web/app/domain/agents";
import { outcomeLine, subjectOf, speakerName, loopSaid, windowClockLines } from "../../../apps/web/app/domain/working";

import type { AgentSummary, RunProgress, SaidLine } from "../../../apps/web/shared/types";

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
  // The top bar says the window's time left while it is open: that the chat agent listens, and the time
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

// What the room's reasoning block reads off a round's picture: the one line the round says of the stage it is at
// now, at whatever stage that is, with nothing of the answer's draft among it and no earlier line shown in its place.
describe("what the thinking line says of a loop", () => {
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

  const t = (key: string): string => key;
  const saidHere = (over: Partial<RunProgress>): string => loopSaid(t, true, progress(over));

  test("is nothing of the round away from this room's work", () => {
    const busy = progress({ thinking: "a thought of another room", said: said(["A line of another room."]) });

    expect(loopSaid(t, false, busy)).toBe("room.label.thinking_elsewhere");
    expect(loopSaid(t, false, null)).toBe("room.label.thinking_elsewhere");
  });

  test("is the thought while thinking, and the last line the round wrote otherwise", () => {
    const lines = said(["Reading the plan first.", "Listing the folder."]);

    expect(saidHere({ thinking: "Weighing the two.", said: lines })).toBe("Weighing the two.");
    expect(saidHere({ said: lines })).toBe("Listing the folder.");
    expect(saidHere({ phase: "writing", thinking: "Weighing the two.", said: lines })).toBe("Listing the folder.");
    expect(saidHere({ said: said(["Reading with cat <<EOF is no mark."]) })).toBe("Reading with cat <<EOF is no mark.");
  });

  test("drops a draft of the answer, and never shows an earlier line in a last one's place", () => {
    expect(saidHere({ phase: "writing", said: said(["Reading the plan first.", "Now the answer. <<SKIP: still typing>>"]) })).toBe("agents.status.writing");
    expect(saidHere({ phase: "writing", said: said(["Reading the plan first.", "   "]) })).toBe("agents.status.writing");
    expect(saidHere({ thinking: "The answer is <<SEND>>", said: said(["<<WAIT>>"]) })).toBe("room.label.thinking");
    expect(saidHere({ thinking: "The answer is <<SEND>>", said: said(["Listing the folder."]) })).toBe("Listing the folder.");
  });

  test("is the stage's name where the round has said nothing", () => {
    expect(saidHere({})).toBe("room.label.thinking");
    expect(loopSaid(t, true, null)).toBe("room.label.thinking");
    expect(saidHere({ phase: "waiting" })).toBe("agents.status.waiting_engine");
  });
});
