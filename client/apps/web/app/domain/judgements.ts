import type { ExactMessageId, Judgement, JudgementMark, JudgementRoad } from "#shared/types";
import { chatAgent } from "#shared/agent-names";

import type { Translate } from "#shared/wording";

export interface StageMeta {
  slug: string;
  label: string;
  // Whether the stage judged the answer on its way out rather than the message the round read: its verdicts stand in
  // the answer's draft spread and never under a person's message (docs/web.md, the room screen's verdicts).
  answer?: true;
}

// The stages the bot records, in the order a run produces them, each with the key of the name the
// owner uses for it. A gate's stage names the same key the gate list does, so a gate is never
// called two things.
export const STAGES: readonly StageMeta[] = [
  { slug: "chat", label: "room.label.stage_chat" },
  { slug: "supervisor", label: "room.label.stage_supervisor" },
  // The content gate, the leak check that no longer runs, the rewrite it asked for and an addition it
  // once asked for. Nothing records under these names any more and the rounds that did are still
  // read, so they keep their names here.
  { slug: "content-judge", label: "gates.label.content_judge", answer: true },
  { slug: "content-rewrite", label: "room.label.stage_content_rewrite", answer: true },
  { slug: "content-append", label: "room.label.stage_content_append", answer: true },
  { slug: "owed-again", label: "room.label.stage_owed_again", answer: true },
  { slug: "language-again", label: "room.label.stage_language_again", answer: true },
  { slug: "record-again", label: "room.label.stage_record_again", answer: true },
  { slug: "wake-again", label: "room.label.stage_wake_again", answer: true },
  { slug: "rule-again", label: "room.label.stage_rule_again", answer: true },
  { slug: "wording-again", label: "room.label.stage_wording_again", answer: true },
  { slug: "output-format", label: "gates.label.output_format", answer: true },
  { slug: "system-documents", label: "gates.label.system_documents" },
  { slug: "library-knowledge", label: "gates.label.library_knowledge" },
  { slug: "situation-rules", label: "gates.label.situation_rules" },
  { slug: "room-memories", label: "gates.label.room_memories" },
  // The gate that picked the room's own rules, which went with the rules themselves. Nothing records
  // under this name any more and the rounds that did are still read, so it keeps its name here.
  { slug: "room-rules", label: "gates.label.room_rules" },
  // The one gate that picked every kind of reference before the three did. Nothing records under
  // this name any more and the rounds that did are still read, so it keeps its name here.
  { slug: "classifier", label: "gates.label.classifier" },
  // Two gates that no longer run, whose recorded rounds are still read under their names.
  { slug: "output-decide", label: "gates.label.output_decide", answer: true },
  { slug: "output-verify", label: "gates.label.output_verify", answer: true },
  // The person book's search is a picker like the three and stands beside them, but it is not one
  // of the gates the gate screen tries by hand, so it is named here rather than in that list.
  { slug: "people-search", label: "room.label.stage_people_search" },
  { slug: "sanitizer", label: "room.label.stage_sanitizer" },
  { slug: "send", label: "room.label.stage_send", answer: true },
  // The round's instruction pipeline, row by row as the gate wrote it (the receiver's docs/instruction.md).
  { slug: "draft", label: "room.label.stage_draft", answer: true },
  // A message a round read before the last one it read, pointing at the message its verdicts stand under.
  { slug: "read-with", label: "room.label.stage_read_with" },
  // The ending of a round that went silent, which the room also stands as a line of its own.
  { slug: "skipped", label: "room.label.stage_skipped" }
];

const STAGE_LABELS = new Map(STAGES.map((stage) => [stage.slug, stage.label]));
const ANSWER_STAGES = new Set(STAGES.filter((stage) => stage.answer === true).map((stage) => stage.slug));

/** Whether a verdict judged the answer on its way out — its draft, its send, its checks and rewrites — rather than
 * the message the round read. */
export function judgesAnswer(judgement: JudgementMark): boolean {
  return ANSWER_STAGES.has(judgement.stage);
}

// A stage the app does not know stands as the pack's word for another stage, never as the code the record wrote
// (docs/web.md, 「A code the console has no word for」); `stageCode` hands the code on for the administrator's tooltip.
export function stageLabel(t: Translate, stage: string): string {
  // The chat stage is the chat agent's own round, called by the label the deployment gives it.
  if (stage === "chat") return chatAgent().label;

  const key = STAGE_LABELS.get(stage);

  return key === undefined ? t("room.label.stage_other") : t(key);
}

// How a road ended, in the owner's words. An outcome the app does not know stands as the pack's word for another
// result, the same way a stage does.
const ROAD_OUTCOMES = new Map([
  ["answered", "room.label.road_answered"],
  ["timeout", "room.label.road_timeout"],
  ["busy-skip", "room.label.road_busy_skip"],
  ["too-large", "room.label.road_too_large"],
  ["error", "room.label.road_error"],
  ["stopped", "room.label.road_stopped"],
  ["unavailable", "room.label.road_unavailable"]
]);

export function roadOutcome(t: Translate, outcome: string): string {
  const key = ROAD_OUTCOMES.get(outcome);

  return key === undefined ? t("room.label.road_outcome_other") : t(key);
}

// Which road it was, as the record names it: the provider, and the model where the road got as
// far as naming one — a provider that was not there to ask names none.
export function roadName(road: JudgementRoad): string {
  return road.model === "" ? road.provider : `${road.provider} · ${road.model}`;
}

export function judgementsByMessage<J extends JudgementMark>(judgements: readonly J[]): Map<ExactMessageId, J[]> {
  const index = new Map<ExactMessageId, J[]>();

  for (const judgement of judgements) {
    if (judgement.messageId === null) {
      continue;
    }

    const bucket = index.get(judgement.messageId);

    if (bucket === undefined) {
      index.set(judgement.messageId, [judgement]);
      continue;
    }

    bucket.push(judgement);
  }

  for (const bucket of index.values()) {
    bucket.sort((left, right) => left.createdAt - right.createdAt || left.id - right.id);
  }

  return index;
}

// Where each verdict stands (docs/web.md, the room screen's verdicts): a person's message carries what the round that read it decided of
// it, and the round's answer carries what drafted, checked and sent it.

/** What of a message the screen needs to tell where its verdicts stand. */
export interface HomedMessage {
  messageId: ExactMessageId;
  agent?: boolean;
  round?: string | null;
}

// The stages that are the round deciding about the message it read, or saying it read one along with
// another: what they say is the message's outcome rather than a card under it.
const ROUND_STAGES = new Set(["chat", "supervisor", "skipped", "read-with"]);
const READ_WITH_STAGE = "read-with";

/** Whether a verdict is the round's own word on the message it read. */
export function decidesMessage(judgement: JudgementMark): boolean {
  return ROUND_STAGES.has(judgement.stage);
}

// The last message of each round's answer on the page, and, for each round, the person's message carrying the
// round's own verdict, else any of the round's verdicts on a person's message.
export interface RoundPlaces {
  answers: Map<string, ExactMessageId>;
  read: Map<string, ExactMessageId>;
}

export function roundPlaces(messages: readonly HomedMessage[], judgements: readonly JudgementMark[]): RoundPlaces {
  const agents = new Set(messages.filter((message) => message.agent === true).map((message) => message.messageId));
  const answers = new Map<string, ExactMessageId>();

  for (const message of messages) {
    if (message.agent === true && message.round != null) answers.set(message.round, message.messageId);
  }

  const decided = new Map<string, ExactMessageId>();
  const any = new Map<string, ExactMessageId>();

  for (const judgement of [...judgements].sort((left, right) => left.createdAt - right.createdAt || left.id - right.id)) {
    if (judgement.round == null || judgement.messageId === null || judgesAnswer(judgement) || agents.has(judgement.messageId)) continue;

    any.set(judgement.round, judgement.messageId);
    if (decidesMessage(judgement) && judgement.stage !== READ_WITH_STAGE) decided.set(judgement.round, judgement.messageId);
  }

  return { answers, read: new Map([...any, ...decided]) };
}

/**
 * The page's verdicts, each under the message it is about: one that judged the answer under the round's answer, and
 * one that judged what the round read under the person's message of the same round, wherever the gate filed it. One
 * with nowhere on the page to stand stands under nothing.
 */
export function homedJudgements<J extends JudgementMark>(messages: readonly HomedMessage[], judgements: readonly J[]): J[] {
  const agents = new Set(messages.filter((message) => message.agent === true).map((message) => message.messageId));
  const { answers, read } = roundPlaces(messages, judgements);

  return judgements.flatMap((judgement) => {
    if (judgement.messageId === null) return [];

    const round = judgement.round ?? null;

    if (judgesAnswer(judgement)) {
      const answer = round === null ? undefined : answers.get(round);

      if (answer !== undefined) return [answer === judgement.messageId ? judgement : { ...judgement, messageId: answer }];

      return agents.has(judgement.messageId) ? [judgement] : [];
    }

    if (!agents.has(judgement.messageId)) return [judgement];

    const person = round === null ? undefined : read.get(round);

    return person === undefined ? [] : [{ ...judgement, messageId: person }];
  });
}

/** A verdict's card: the page's mark worn by what its whole verdict carries, where that was read. */
export function wholeOf(mark: JudgementMark, read: Judgement | undefined): Judgement {
  return read === undefined ? { detail: null, ...mark } : { ...read, ...mark };
}

/**
 * Verdicts read whole by their numbers, within the seconds they were written in, since the gate finds a room's verdicts
 * by their time (docs/web.md, 「What a copy holds」). One the gate no longer holds comes back as none.
 */
export async function readWholeJudgements(chatId: number, marks: readonly JudgementMark[]): Promise<Judgement[]> {
  if (marks.length === 0) return [];

  const times = marks.map((mark) => mark.createdAt);
  const query = { ids: marks.map((mark) => mark.id).join(","), from: Math.min(...times), to: Math.max(...times) };

  return (await $fetch<{ judgements: Judgement[] }>(`/api/rooms/${chatId}/judgements`, { query })).judgements;
}
