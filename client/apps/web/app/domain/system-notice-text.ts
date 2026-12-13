import { untilText } from "./usage";

import type { Translate } from "#shared/wording";

// The sentence of a login's end, as the notices tab shows it and the console's push rings it (docs/web.md,
// 「Notifications」).

const NODE_TOKEN_LINES = { gone: "side.status.token_gone", missing: "side.status.token_missing" } as const;

/** The account by the name a screen calls it, then how long is left, `left` in seconds, or that it has ended. */
export function systemNoticeLine(t: Translate, name: string, login: "here" | "node-token", stands: "ending" | "gone" | "missing", left: number): string {
  const ending = stands === "ending" && left > 0 ? { name, time: untilText(t, left) } : null;

  if (login === "here") {
    return ending === null ? t("side.status.login_gone", { name }) : t("side.status.login_ending", ending);
  }

  if (ending !== null) return t("side.status.token_ending", ending);

  return t(NODE_TOKEN_LINES[stands === "missing" ? "missing" : "gone"], { name });
}
