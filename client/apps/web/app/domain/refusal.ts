// A refused call of an editor's function (docs/web.md, 「Lent editors」), read from either shape: the console's own
// routes answer `data.message` with `data.data`, and a borrowing screen rejects with `code`, `message` and `data`.
export interface Refusal {
  code?: string;
  // What was said, and the console's own routes' sentence, already in the reader's words.
  message?: string;
  sentence?: string;
  nodes?: string[];
  edges?: string[];
}

interface Thrown {
  code?: unknown;
  message?: unknown;
  data?: { message?: unknown; nodes?: string[]; edges?: string[]; data?: { code?: string; nodes?: string[]; edges?: string[] } } | null;
}

export function refusalOf(error: unknown): Refusal {
  const thrown = (error ?? {}) as Thrown;
  const answered = thrown.data;

  if (typeof answered?.message === "string") return { sentence: answered.message, message: answered.message, ...answered.data };
  if (typeof thrown.code !== "string") return {};

  return { code: thrown.code, message: typeof thrown.message === "string" ? thrown.message : undefined, nodes: answered?.nodes, edges: answered?.edges };
}

/** What a refusal reads as: the console's sentence, else the pack's one for its code, else what was said, else the
 *  caller's own words. */
export function refusalText(refusal: Refusal, codes: Record<string, string>, t: (key: string) => string, fallback: string): string {
  if (refusal.sentence) return refusal.sentence;

  const key = refusal.code === undefined ? undefined : codes[refusal.code];

  return key === undefined ? refusal.message || fallback : t(key);
}
