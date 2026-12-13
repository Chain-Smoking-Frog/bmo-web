import { joinURL } from "ufo";

import { loginText } from "#shared/claude-logins";
import { ACCOUNTS_ADDRESS, consoleBase } from "#shared/paths";
import { wording } from "#shared/wording";
import { systemNoticeLine } from "../../app/domain/system-notice-text";
import { clipBody } from "./push";

import type { PushPayload } from "#shared/types";

// A Claude login's end as the console's push says it (docs/web.md, 「Notifications」).

// The kinds agency tells a login's end by: its server's own, and the one its TypeScript side publishes.
export const LOGIN_END_KINDS = ["account.changed", "account-login-notice"] as const;

export interface LoginEnd {
  account: string;
  name: string;
  login: "here" | "node-token";
  stands: "ending" | "gone" | "missing";
  leftMs: number | null;
}

/** The login's end an event of agency's stream carries, or null where it tells none. */
export function loginEndOf(event: { kind?: unknown; data?: unknown }): LoginEnd | null {
  if (!(LOGIN_END_KINDS as readonly unknown[]).includes(event.kind) || typeof event.data !== "object" || event.data === null) return null;

  const data = event.data as Partial<LoginEnd>;

  return data.login === undefined || data.stands === undefined ? null : (data as LoginEnd);
}

/** The notification of a login's end, the account named by `number` as the screens count it. */
export function systemPush(base: string, end: LoginEnd, number: number | null): PushPayload {
  const left = (end.leftMs ?? 0) / 1000;

  return {
    kind: "system",
    title: wording("push.title.system"),
    body: clipBody(systemNoticeLine(wording, loginText(wording, end.name, number), end.login, end.stands, left)),
    url: joinURL(consoleBase(base), ACCOUNTS_ADDRESS),
    // A later telling of one login replaces the earlier on the screen.
    tag: `system:${end.account}:${end.login}`
  };
}
