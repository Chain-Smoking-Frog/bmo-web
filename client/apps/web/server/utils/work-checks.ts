import { wording } from "#shared/wording";

import type { WorkCheckContent } from "#shared/agency";

// The work checks' routes as the console relays them (docs/web.md, 「Pipeline screen」, the checks tab). The agency's
// refusals are said by the pack's sentence for the code, and a refused value under its field.

/** How a refusal of the pipeline's work check routes reads to the person. */
export const WORK_CHECK_CALL = {
  codes: {
    "work-check-exists": "pipelines.error.check_exists",
    "no-work-check": "pipelines.error.check_missing"
  },
  fields: {
    name: "pipelines.error.check_name",
    label: "pipelines.error.check_label",
    command: "pipelines.error.check_command",
    words: "pipelines.error.check_words",
    repositories: "pipelines.error.check_repositories",
    timeoutSeconds: "pipelines.error.check_timeout"
  }
};

function plain(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A check's content as the body gives it; null where a field is not of its type. Whether a value stands is the agency's
 * to say. */
export function workCheckContentOf(body: unknown): WorkCheckContent | null {
  const given = plain(body);

  if (given === null) return null;

  const { label, command, words, repositories, once, enabled, timeoutSeconds } = given;

  if (typeof label !== "string" || typeof command !== "string" || typeof words !== "string") return null;
  if (!Array.isArray(repositories) || !repositories.every((one) => typeof one === "string")) return null;
  if (typeof once !== "boolean" || typeof enabled !== "boolean") return null;
  if (typeof timeoutSeconds !== "number" || !Number.isFinite(timeoutSeconds)) return null;

  return { label, command, words, repositories, once, enabled, timeoutSeconds };
}

/** The name a body or a path gives a check. */
export function workCheckNameOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function BAD_WORK_CHECK(): never {
  throw fail(400, wording("common.error.bad_action"));
}
