import { wording } from "#shared/wording";

// Why a round came back with nothing, by the receiver's code for it.
const UNANSWERED: Readonly<Record<string, string>> = {
  resting: "documents.message.unanswered_resting",
  limit: "documents.message.unanswered_limit",
  outage: "documents.message.unanswered_outage"
};

export function unansweredWords(error: unknown): string {
  const code = (error as { data?: { code?: unknown } } | null)?.data?.code;

  return wording(typeof code === "string" ? (UNANSWERED[code] ?? "documents.message.unanswered_other") : "documents.message.unanswered_other");
}
