import { POLL_INTERVAL_MS } from "#shared/config";
import { loginNumbers, loginText } from "#shared/claude-logins";
import { formatShortDay } from "bmo-ui/app/domain/time";
import { useAdministrator } from "./access";
import { holdsLogin } from "./accounts";
import { useLiveRefresh } from "./events";
import { sameKept } from "./same-kept";
import { untilText } from "./usage";

import type { ClaudeAccountView, FallbackView } from "#shared/types";
import type { Translate } from "#shared/wording";

// The system's notices in the side panel's notices tab (docs/web.md, 「The side panel」): a Claude login near its end
// or ended, and an account's token for the work nodes that is near its end, gone or never made. They are worked out
// from the accounts as they stand, so one leaves once its login is signed in again.

// A sign-in publishes no event, so the accounts are read again on this clock as well.
const READ_EVERY_MS = 5 * 60_000;

export interface SystemNotice {
  // Names the notice and the end it is about, so a new ending is unread again.
  key: string;
  account: string;
  accountName: string;
  accountNumber: number | undefined;
  login: "here" | "node-token";
  stands: "ending" | "gone" | "missing";
  endsAt: number | null;
  // When the token for the work nodes ends, on an ending or ended login whose runs go out on it; null otherwise.
  tokenEndsAt: number | null;
  command: string | null;
}

/** The notices the accounts give, in the accounts' order, a login's before its node token's. */
export function systemNotices(accounts: readonly ClaudeAccountView[]): SystemNotice[] {
  const numbers = loginNumbers(accounts);

  return accounts.flatMap((account) => {
    const named = { account: account.id, accountName: account.name, accountNumber: numbers.get(account.id) };
    const notices: SystemNotice[] = [];

    if (holdsLogin(account) && (account.login === "ending" || account.login === "gone")) {
      notices.push({
        ...named,
        key: `s:login:${account.id}:${account.loginEndsAt ?? "gone"}`,
        login: "here",
        stands: account.login,
        endsAt: account.loginEndsAt,
        tokenEndsAt: account.onToken ? account.nodeTokenEndsAt : null,
        command: account.loginCommand
      });
    }

    if (account.nodeToken !== null) {
      const { stands, endsAt } = account.nodeToken;

      notices.push({
        ...named,
        key: `s:node:${account.id}:${stands}:${endsAt ?? "none"}`,
        login: "node-token",
        stands,
        endsAt,
        tokenEndsAt: null,
        command: account.nodeTokenCommand
      });
    }

    return notices;
  });
}

const NODE_TOKEN_LINES = { gone: "side.status.token_gone", missing: "side.status.token_missing" } as const;

/** What a system notice says: the account, then how long is left or that it has ended. */
export function systemNoticeText(t: Translate, notice: SystemNotice, now: number): string {
  const name = loginText(t, notice.accountName, notice.accountNumber);
  const left = notice.stands === "ending" && notice.endsAt !== null ? notice.endsAt - now : 0;
  const ending = left > 0 ? { name, time: untilText(t, left) } : null;

  if (notice.login === "here") {
    return ending === null ? t("side.status.login_gone", { name }) : t("side.status.login_ending", ending);
  }

  if (ending !== null) return t("side.status.token_ending", ending);

  return t(NODE_TOKEN_LINES[notice.stands === "missing" ? "missing" : "gone"], { name });
}

/** That the account runs on its token for the work nodes meanwhile, how long the token has left and the day it ends,
 * or null. */
export function systemTokenText(t: Translate, notice: SystemNotice, now: number): string | null {
  if (notice.tokenEndsAt === null) return null;

  return t("side.status.on_token", { time: untilText(t, notice.tokenEndsAt - now), date: formatShortDay(t, notice.tokenEndsAt) });
}

export interface SystemNotices {
  notices: ComputedRef<SystemNotice[]>;
  reread: () => void;
}

let state: Ref<ClaudeAccountView[]> | null = null;
let reading: Promise<void> | null = null;
let clock: ReturnType<typeof setInterval> | null = null;

/** The system notices of a platform administrator, none for anyone else, the accounts read once for every place that
 * shows or counts them. */
export function useSystemNotices(): SystemNotices {
  const administrator = useAdministrator();
  const held = hold();

  function reread(): void {
    if (administrator.value) void reload();
  }

  if (import.meta.client && !held.value.length) reread();

  useLiveRefresh(reread, { on: ["agency-account"], everyMs: POLL_INTERVAL_MS });

  return { notices: computed(() => (administrator.value ? systemNotices(held.value) : [])), reread };
}

// The one clock, started by the first read and kept whichever screen asked for it.
async function reload(): Promise<void> {
  clock ??= setInterval(() => void reload(), READ_EVERY_MS);
  reading ??= read().finally(() => {
    reading = null;
  });

  return reading;
}

async function read(): Promise<void> {
  const held = hold();

  try {
    held.value = sameKept(held.value, (await $fetch<FallbackView>("/api/fallback")).accounts);
  } catch {
    // A read that failed says nothing: the next one asks again, and the screen keeps the last list.
  }
}

function hold(): Ref<ClaudeAccountView[]> {
  state ??= ref<ClaudeAccountView[]>([]);

  return state;
}
