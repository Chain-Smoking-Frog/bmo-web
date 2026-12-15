// The words and marks the pipeline screen tells its node kinds and ports by (docs/web.md, 「Pipeline screen」): the pack
// keys are written whole here, since a key is never built out of pieces.

import type { PipelineCondition, PipelineNodeKind } from "#shared/agency";

/** The kinds of node, in the order the palette lists them. */
export const KINDS: readonly PipelineNodeKind[] = ["work", "instruction", "tool", "review", "check", "join"];

export const KIND_LABEL: Record<PipelineNodeKind, string> = {
  work: "pipelines.label.kind_work",
  instruction: "pipelines.label.kind_instruction",
  tool: "pipelines.label.kind_tool",
  review: "pipelines.label.kind_review",
  check: "pipelines.label.kind_check",
  join: "pipelines.label.kind_join"
};

export const KIND_ICON: Record<PipelineNodeKind, string> = {
  work: "i-material-symbols-smart-toy-outline",
  instruction: "i-material-symbols-sticky-note-2-outline",
  tool: "i-material-symbols-build-outline",
  review: "i-material-symbols-rate-review-outline",
  check: "i-material-symbols-fact-check-outline",
  join: "i-material-symbols-call-merge"
};

/** The pack key of a condition's word on a node of a kind: a review sends back where a check fails. */
export function conditionKey(kind: PipelineNodeKind, when: PipelineCondition): string {
  if (when === "pass") return "pipelines.label.port_pass";
  if (when === "fail") return kind === "review" ? "pipelines.label.port_send_back" : "pipelines.label.port_fail";

  return "pipelines.label.port_always";
}

/** The pack key a wire is labelled by, none on a wire leaving a node that offers `always` alone. */
export function wireKey(kind: PipelineNodeKind, when: PipelineCondition): string | null {
  return when === "always" && kind !== "check" && kind !== "review" ? null : conditionKey(kind, when);
}
