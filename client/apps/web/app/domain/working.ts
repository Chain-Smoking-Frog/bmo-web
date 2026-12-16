import { isBrainCall } from "#shared/mcp-names";
import { agentNameLabel, bmoLabel } from "./agents";
import { subjectOf as joinedSubject } from "#shared/particles";
import { timerClock } from "bmo-ui/app/domain/time";

import type { AgentLogLine, TurnAction, TurnSpeaker } from "#shared/types";
import type { RoomOutcome } from "./events";
import type { Translate } from "#shared/wording";

// A name joined to the subject particle its last sound asks for, which the pack takes as {subject}: the name comes
// from another unit, so no key of the pack can carry the particle itself.
export function subjectOf(t: Translate, name: string): string {
  return joinedSubject(t, name);
}

// Who a turn is, by the name a person calls it: a supervisor under the label its row in the agents table carries,
// and the default answerer under the chat agent's own; never the registration name the turn carries, but where the catalogue holds no
// label for it.
export function turnName(t: Translate, speaker: TurnSpeaker | undefined): string {
  return speaker === undefined ? bmoLabel() : agentNameLabel(t, { name: speaker.name });
}

// What the chat agent's row says while it only listens in a group room's open window: that the room's chat is
// on, that it listens, under the name its turn's line wears there, and how long the window has left,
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

// Why a turn left no answer, naming the agent whose turn it was by the name a person calls it.
export function outcomeLine(t: Translate, outcome: RoomOutcome): string {
  const name = turnName(t, outcome.speaker);

  return t(outcome.key, { name, subject: subjectOf(t, name) });
}

// What a turn read from the brain: the documents the reference put in front of it, and its calls to the brain's
// reading tools (docs/web.md, the room screen's brain chip).
export function brainActions(actions: readonly TurnAction[]): TurnAction[] {
  return actions.filter((action) => action.kind === "context" || (action.kind === "tool" && isBrainCall(action.tool?.name ?? action.name, action.text)));
}

export function turnActions(lines: readonly AgentLogLine[]): TurnAction[] {
  const actions: TurnAction[] = [];
  const calls = new Map<string, TurnAction>();

  for (const line of lines) {
    if (line.kind === "context" || line.kind === "tool") {
      // A reference document keeps how it went in; a call's ending is written onto it below.
      const state = line.kind === "context" && (line.state === "attached" || line.state === "held") ? line.state : null;
      const action: TurnAction = { kind: line.kind, name: line.name, tool: line.tool, text: line.text, state };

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
