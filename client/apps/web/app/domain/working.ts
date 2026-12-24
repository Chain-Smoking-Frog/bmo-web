import { agentNameLabel, bmoLabel } from "./agents";
import { GENERIC_TOOL_ICON, toolCall } from "./log";
import { toolFace } from "./tool-face";
import { tokenText } from "./usage";
import { subjectOf as joinedSubject } from "#shared/particles";
import { timerClock } from "bmo-ui/app/domain/time";

import type { LoopEntry } from "./presence";
import type { LoopState, LoopTool, RoundSpeaker } from "#shared/types";
import type { RoomOutcome } from "./events";
import type { AvatarProps } from "@nuxt/ui";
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

// One call on the room's thinking line: the tool's name, what it was asked, and how it ended, null while it runs.
export interface ThinkingTool {
  text: string;
  suffix: string;
  icon: string;
  state: LoopTool["state"];
}

// What the room's thinking line says of one loop: the word for what it is doing, when it began in epoch milliseconds,
// what it has put out, and the words and calls of the work where the room is sent them.
export interface LoopDoing {
  word: string;
  since: number;
  tokens: number;
  said: string | null;
  tools: ThinkingTool[];
}

// One supervisor on the line, by its name and face.
export interface ThinkingAgent extends LoopDoing {
  key: string;
  name: string;
  face: AvatarProps;
}

const LOOP_WORDS: Readonly<Record<LoopState, string>> = {
  thinking: "room.label.thinking",
  writing: "room.label.loop_writing",
  command: "room.label.loop_command",
  reading: "room.label.loop_reading",
  editing: "room.label.loop_editing",
  searching: "room.label.loop_searching",
  web: "room.label.loop_web",
  tool: "room.label.loop_tool",
  working: "room.label.loop_working"
};

// A call that names no tool wears the line's word for one, and a call whose arguments say nothing has no suffix.
function thinkingTool(t: Translate, { name, text, state }: LoopTool): ThinkingTool {
  const { description, head } = toolCall(name, text);
  const raw = text.trim() === "{}" ? "" : text;

  return { text: name === null ? t(LOOP_WORDS.tool) : toolFace(t, name), suffix: description || head || raw, icon: GENERIC_TOOL_ICON, state };
}

// What one loop is doing, read from its own event alone (docs/web.md, 「What it is doing right now」). A state the
// console has no word for reads as working, and a text holding nothing or an answer mark says nothing.
export function loopDoing(t: Translate, loop: Pick<LoopEntry, "since" | "state" | "tokens" | "work">): LoopDoing {
  const said = loop.work?.said ?? null;

  return {
    word: t(Object.hasOwn(LOOP_WORDS, loop.state ?? "thinking") ? LOOP_WORDS[loop.state ?? "thinking"] : LOOP_WORDS.working),
    since: loop.since,
    tokens: loop.tokens,
    said: said === null || said.trim() === "" || holdsAnswerMark(said) ? null : said,
    tools: (loop.work?.tools ?? []).map((tool) => thinkingTool(t, tool))
  };
}

// The faint figures beside the word: how long it has been at it, and its tokens once it has put any out.
export function loopFigures(t: Translate, seconds: number, tokens: number): string {
  const time = timerClock(seconds);

  return tokens > 0 ? t("room.label.loop_figures", { time, tokens: tokenText(tokens) }) : time;
}
