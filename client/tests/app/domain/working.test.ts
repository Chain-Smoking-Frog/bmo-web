import { beforeEach, describe, expect, test } from "bun:test";
import { catalogueEntry, catalogueRow } from "../../support/catalogue";
import { DEPLOYED_CHAT_AGENT } from "../../support/chat-agent";

import { wording } from "../../../apps/web/shared/wording";

import { holdCatalogue } from "../../../apps/web/app/domain/agents";
import { outcomeLine, subjectOf, speakerName, loopDoing, loopFigures, windowClockLines } from "../../../apps/web/app/domain/working";

import type { AgentSummary, LoopState } from "../../../apps/web/shared/types";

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

// What the thinking line says of one loop, read from its own event, with nothing of the answer's draft among it.
describe("what the thinking line says of a loop", () => {
  const t = (key: string): string => key;
  const doing = (over: Partial<Parameters<typeof loopDoing>[1]> = {}): ReturnType<typeof loopDoing> => loopDoing(t, { since: 900, tokens: 0, ...over });

  test("names its state, reading one with none as thinking and an unknown one as working", () => {
    expect(doing().word).toBe("room.label.thinking");
    expect(doing({ state: "command" }).word).toBe("room.label.loop_command");
    expect(doing({ state: "dreaming" as LoopState }).word).toBe("room.label.loop_working");
  });

  test("says nothing of a blank text or a draft of the answer", () => {
    const said = (text: string): string | null => doing({ work: { said: text, tools: [] } }).said;

    expect(said("Reading with cat <<EOF is no mark.")).toBe("Reading with cat <<EOF is no mark.");
    expect(said("Now the answer. <<SKIP: still typing>>")).toBeNull();
    expect(said("   ")).toBeNull();
    expect(doing().said).toBeNull();
  });

  test("tells each call by its description, else what it did, else its own words", () => {
    const tools = [
      { name: "Bash", text: JSON.stringify({ command: "ls", description: "List the folder" }), state: null },
      { name: "Read", text: JSON.stringify({ file_path: "plan.md" }), state: "succeeded" as const },
      { name: "Read", text: "a line cut short", state: "failed" as const },
      { name: null, text: "{}", state: null }
    ];

    expect(doing({ work: { said: null, tools } }).tools.map((tool) => [tool.suffix, tool.state])).toEqual([
      ["List the folder", null],
      ["plan.md", "succeeded"],
      ["a line cut short", "failed"],
      ["", null]
    ]);
  });

  test("counts its tokens beside the time only once there are some", () => {
    expect(loopFigures(t, 65, 0)).toBe("1:05");
    expect(loopFigures(t, 65, 1_200)).toBe("room.label.loop_figures");
  });
});
