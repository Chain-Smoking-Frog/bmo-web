import { isBrainCall } from "#shared/mcp-names";
import { agentNameLabel, bmoLabel } from "./agents";
import { subjectOf as joinedSubject } from "#shared/particles";
import { timerClock } from "bmo-ui/app/domain/time";

import type { AgentLogLine, RunAction, RoundSpeaker, RunProgress } from "#shared/types";
import type { RoomOutcome } from "./events";
import type { Translate } from "#shared/wording";

// A name joined to the subject particle its last sound asks for, which the pack takes as {subject}: the name comes
// from another unit, so no key of the pack can carry the particle itself.
export function subjectOf(t: Translate, name: string): string {
  return joinedSubject(t, name);
}

// Who a round is, by the name a person calls it: a supervisor under the label its row in the agents table carries,
// and the default answerer under the chat agent's own; never the registration name the round carries, but where the catalogue holds no
// label for it.
export function speakerName(t: Translate, speaker: RoundSpeaker | undefined): string {
  return speaker === undefined ? bmoLabel() : agentNameLabel(t, { name: speaker.name });
}

// What the chat agent's row says while it only listens in a group room's open window: that the room's chat is
// on, that it listens, under the name its round's line wears there, and how long the window has left,
// which turns as it ticks down (docs/web.md, 「The listening row」).
export interface ListeningLines {
  enabled: string;
  state: string;
  left: { keypath: string; figures: Record<string, { value: number; text: string }> };
}

export function listeningLines(t: Translate, name: string, secondsLeft: number): ListeningLines {
  const left = Math.max(0, secondsLeft);

  return {
    enabled: t("room.status.chat_enabled"),
    state: t("room.status.agent_listening", { subject: subjectOf(t, name) }),
    left: { keypath: "room.status.listening_left", figures: { time: { value: left, text: timerClock(left) } } }
  };
}

// What the room's top bar says of the window while it is open: that the chat agent listens, as its
// tooltip and its name to a screen reader, and the time left as a timer reads it, which turns as it ticks down
// (docs/web.md, 「The window's time left stands in the top bar」).
export interface WindowClockLines {
  state: string;
  left: { keypath: string; figures: Record<string, { value: number; text: string }> };
}

export function windowClockLines(t: Translate, name: string, secondsLeft: number): WindowClockLines {
  const left = Math.max(0, secondsLeft);

  return {
    state: t("room.status.agent_listening", { subject: subjectOf(t, name) }),
    left: { keypath: "room.status.window_left", figures: { time: { value: left, text: timerClock(left) } } }
  };
}

// Why a turn left no answer, naming the agent whose round it was by the name a person calls it.
export function outcomeLine(t: Translate, outcome: RoomOutcome): string {
  const name = speakerName(t, outcome.speaker);

  return t(outcome.key, { name, subject: subjectOf(t, name) });
}

// What a turn read from the brain: the documents the reference put in front of it, and its calls to the brain's
// reading tools (docs/web.md, the room screen's brain chip).
export function brainActions(actions: readonly RunAction[]): RunAction[] {
  return actions.filter((action) => action.kind === "context" || (action.kind === "tool" && isBrainCall(action.tool?.name ?? action.name, action.text)));
}

export function runActions(lines: readonly AgentLogLine[]): RunAction[] {
  const actions: RunAction[] = [];
  const calls = new Map<string, RunAction>();

  for (const line of lines) {
    if (line.kind === "context" || line.kind === "tool") {
      // A reference document keeps how it went in; a call's ending is written onto it below.
      const state = line.kind === "context" && (line.state === "attached" || line.state === "held") ? line.state : null;
      const action: RunAction = { kind: line.kind, name: line.name, tool: line.tool, text: line.text, state };

      actions.push(action);

      if (line.kind === "tool" && line.ref !== null) {
        calls.set(line.ref, action);
      }

      continue;
    }

    // A result is not an action of its own: it is how the call it answers ended.
    if (line.kind === "tool-result" && line.ref !== null) {
      const called = calls.get(line.ref);

      if (called !== undefined) {
        called.state = line.state === "failed" ? "failed" : "succeeded";
      }
    }
  }

  return actions;
}

// The opening of one of the instruction pipeline's answer marks, as the receiver's `docs/instruction.md` writes them: doubled
// angle brackets and a capitalised word, then either the brackets that close the mark or what the mark carries — a
// reason after a colon, a message's number after a space. Read by its opening, a mark whose reason a bound cut off
// is still one, and a shell's here-document opening is none.
const ANSWER_MARK = /<<[A-Z]+(?:>>|:|\s#)/;

// Whether a text the round wrote holds an answer mark, which makes it a draft of the round's message: drawn nowhere
// before the message is sent, and left out whole, since what its mark cut off would leave is the draft itself
// (docs/web.md, 「Nothing of the answer stands before it is sent」).
function holdsAnswerMark(text: string): boolean {
  return ANSWER_MARK.test(text);
}

// What a round says of itself while it thinks, as the room's reasoning block stands it: the round's progress lines,
// in the order it wrote them, lines holding nothing but spaces and lines holding an answer mark left out whole.
// Nothing where the round is at anything but thinking, so the block stands only while the round thinks.
export function thinkingSaid(progress: RunProgress | null): string[] {
  if (progress?.phase !== "thinking") return [];

  return (progress.said ?? []).map((line) => line.text).filter((text) => text.trim() !== "" && !holdsAnswerMark(text));
}
