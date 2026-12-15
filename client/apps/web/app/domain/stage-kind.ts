import type { JobStageSeat } from "#shared/types";
import type { Translate } from "#shared/wording";

// The kinds the agency's plan runs its stages under, in the console's word for each (WORDING.md). A stage of a
// kind the console has no word for stands as the pack's generic word for a stage, never by the key.
const KIND_WORDS: Record<string, string> = {
  investigation: "agents.label.stage_investigation",
  implementation: "agents.label.stage_implementation",
  verification: "agents.label.stage_verification"
};

/** A kind of stage in the console's word for it; a kind it has no word for is the pack's generic word for a stage. */
export function stageKindText(t: Translate, key: string | null): string {
  const word = key === null ? undefined : KIND_WORDS[key];

  return word === undefined ? t("room.label.stage_other") : t(word);
}

/** A stage's name as every place says it: its kind, then its place among the parts where there are several. */
export function stageNameText(t: Translate, seat: JobStageSeat | null): string {
  const kind = stageKindText(t, seat?.key ?? null);

  if (seat === null || seat.partIndex === null || seat.parts === null || seat.parts <= 1) return kind;

  return `${kind} ${seat.partIndex}/${seat.parts}`;
}
