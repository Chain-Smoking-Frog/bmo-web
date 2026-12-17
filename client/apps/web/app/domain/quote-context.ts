import { QUOTE_SNIPPET_CONTEXT } from "#shared/config";
import { plainSaid } from "./passage-quotes";

// The quoted part of one passage found in the whole text of its message (docs/web.md, the room screen's section on
// quoting passages): what stands before and after it, cut to the context length with an ellipsis on each side cut.
export interface QuoteSnippet {
  prefix: string;
  match: string;
  suffix: string;
}

// Finds the quoted part in the message it was taken from, both read as plain words so markdown marks and line-break
// or spacing differences do not stop the match. Returns null where the passage is not in the original text.
export function quoteSnippet(original: string, passage: string): QuoteSnippet | null {
  const hay = plainSaid(original);
  const needle = plainSaid(passage.replace(/…$/u, ""));

  if (needle === "") return null;

  const at = hay.indexOf(needle);

  if (at < 0) return null;

  const before = [...hay.slice(0, at)];
  const after = [...hay.slice(at + needle.length)];
  const prefix = before.length > QUOTE_SNIPPET_CONTEXT ? `…${before.slice(-QUOTE_SNIPPET_CONTEXT).join("")}` : before.join("");
  const suffix = after.length > QUOTE_SNIPPET_CONTEXT ? `${after.slice(0, QUOTE_SNIPPET_CONTEXT).join("")}…` : after.join("");

  return { prefix, match: hay.slice(at, at + needle.length), suffix };
}
