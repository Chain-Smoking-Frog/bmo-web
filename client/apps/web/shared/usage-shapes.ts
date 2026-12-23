// The shapes of what is used and spent, and the limits on it.

import type { AgentContext, AgentTokenUsage } from "./agent-shapes";
import type { StopTarget } from "./live-shapes";

// The four kinds of token a run reports, as a window's rows add them up. Null is not nought: it
// says the rows this was read from were written before the kinds were kept apart, and nothing at
// all is known about how the traffic divided.
export interface TokenSplit {
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
}

export interface ControlStatus {
  reachable: boolean;
  // The owner's own private chat, as the bot names it. A screen knows whose room it is
  // standing in by this, and nothing but this; a bot that does not answer leaves it null.
  ownerChatId: number | null;
}

// One line of a tally, whichever way the rows were grouped. The plain total counts every row
// there is; the kinds cover only the rows carrying them, and the two unsplit figures — how many
// rows carry none and what those carry — say how much of the line they do not cover, so a figure
// worked out from the kinds is never shown without saying what it leaves out.
export interface UsageTally extends TokenSplit {
  tokens: number;
  runs: number;
  unsplitRuns: number;
  unsplitTokens: number;
}

// The slot the chat runs on now, as the agency names it (docs/web.md, 「Usage in the title bar」): the provider its
// road answers on, under the label the agency gives it, and the login it walks to where the provider holds logins,
// with how many it holds, which is what says whether naming one tells anything apart. Its two windows are the
// agency's headline pick of the slot's own; a window it states no reading for is null.
export interface ActiveUsage {
  provider: string;
  label: string;
  account: string | null;
  accountName: string | null;
  // The login's number within the account that owns it, counted from the accounts the console reads, or null where
  // the screen has no number for it and its name stands (docs/web.md, 「System and organisation」, the supply tab).
  loginNumber: number | null;
  logins: number;
  session: HeadlineWindow | null;
  week: HeadlineWindow | null;
  // What a provider paid by the request has left, where the agency reads one.
  balance: UsageBalance | null;
}

// What an account or a provider has left in money, as its balance reader last read it: the amount, its currency
// and when it was read, in epoch seconds.
export interface UsageBalance {
  amount: number;
  currency: string;
  seenAt: number;
  // The request allowance read with it, where its provider states one: how many requests of the day are used,
  // the day's ceiling, how many are left, and what the allowance covers as the agency's word for it, or null
  // where it covers every request.
  requests: { used: number; limit: number; left: number; scope: string | null } | null;
}

// One registered account and what it has left: its own session and weekly windows and no other account's, null
// where the agency states none.
export interface AccountUsage {
  id: string;
  name: string;
  // The login's number within the account that owns it, counted over every login the reader is told of, or null
  // where none was counted and its name stands (docs/web.md, 「System and organisation」, the supply tab).
  loginNumber: number | null;
  provider: string;
  label: string;
  session: HeadlineWindow | null;
  week: HeadlineWindow | null;
  balance: UsageBalance | null;
}

// A provider's own road and what it has left in money: one that is switched on and keeps a balance, other than
// the slot the chat runs on.
export interface RoadUsage {
  provider: string;
  label: string;
  balance: UsageBalance;
}

// One meter a person's usage source answered: how much was used, the limit and what is left where the source states
// them, what the figures count, and when it resets in epoch seconds.
export interface UsageSourceMeter {
  name: string;
  used: number;
  limit: number | null;
  remaining: number | null;
  unit: string | null;
  resetsAt: number | null;
}

// A usage source the signed-in person added (the agency's `docs/usage-sources.md`): its last reading, and why the
// last read failed where it did. The secret is a name, never a value.
export interface UsageSource {
  id: number;
  name: string;
  url: string;
  secret: string | null;
  enabled: boolean;
  meters: UsageSourceMeter[];
  readAt: number | null;
  failure: string | null;
  failedAt: number | null;
}

// The platform's supply as a platform screen reads it: the slot the chat runs on, each provider's road that keeps a
// balance, and every account the platform lists.
export interface PlatformUsage {
  // Null where the agency names no slot.
  active: ActiveUsage | null;
  // Each provider's own road that keeps a balance, in the order the agency lists the providers.
  roads: RoadUsage[];
  // In the order the agency lists them.
  accounts: AccountUsage[];
}

// One person's own logins, each with what it has left, by the person's user id.
export interface PersonUsage {
  user: string;
  accounts: AccountUsage[];
}

// What the reader's own usage is: the logins the relations answer them owner of and nothing of anyone else's, an
// administrator's adding the platform's roads that keep a balance, with the platform's supply apart for the
// administrator's platform screens.
export interface UsageView {
  // The first of the reader's own logins, the slot their own work goes out on; null where they hold none.
  active: ActiveUsage | null;
  // For an administrator, each provider's own road on the platform that keeps a balance; none for anyone else.
  roads: RoadUsage[];
  // The reader's own logins, in the order the agency lists them.
  accounts: AccountUsage[];
  // What each worker's jobs have spent over the week, only where the agency carries a figure.
  agents: AgentTokenUsage[];
  contexts: AgentContext[];
  // The platform's supply, for an administrator alone; null for anyone else.
  platform: PlatformUsage | null;
  // Each person's own logins, for an administrator's list of people; none for anyone else.
  people: PersonUsage[];
}

// One of a slot's two headline windows, as the bot picked it: its share and when it starts over.
export interface HeadlineWindow {
  name: string;
  utilization: number;
  resetsAt: number | null;
  durationMinutes: number | null;
  limitName: string | null;
}

// The fallback as the agency answers it (its `docs/api.md`, 「providers, models and model files」): the account runs
// on Claude Code go out on now, and the Claude Code entry's own list, the accounts in the order it walks them. What the
// screen learns of a credential is the path it is reached by — no token and no file body is here.
export interface FallbackView {
  accounts: ClaudeAccountView[];
}

export interface FallbackChanged {
  ok: true;
}

/** A Claude account's sign-in under way: its identifier and the address it is approved at (the agency's
 * `docs/cache-fallback.md`, 「Signing an account in from the console」). */
export interface ClaudeLoginStarted {
  login: string;
  url: string;
  // The name of the account it signs in: the one the agency gave a new login whose start named none.
  name: string;
}

// What the bot answers when one runner is stopped from a run's row. The row is closed by the
// runner itself once the signal reaches it, so this says only which unit was asked to end.
/**
 * What a stop answers with. The target is the one it reached, and the state says how far it got:
 * a run asked to stop is still winding up, a run confirmed is gone (`the agency's docs/agent-control.md`
 * 「Stopping」). `unit` and `agent` stand where the target was a unit and a row still named one,
 * which is what the board read back before targets had a kind of their own.
 */
export interface RunStopped {
  ok: true;
  target: StopTarget;
  state: "asked" | "confirmed";
  // How many runs this one stop reached: one for a run, an item's own count for an item.
  runs: number;
  unit?: string;
  agent?: string;
}

// What stopping everything answers with: what was asked, and what could not be — a run that ended
// between the reading and the asking is the ordinary way the second happens, and it never keeps
// the rest running.
export interface RunStopAll {
  ok: true;
  stopped: Omit<RunStopped, "ok">[];
  refused: { target: StopTarget; why: string }[];
}

// What a screen may know about a Claude account. It is the account's own row, its place in the
// order the Claude road walks, one fact about its login — whether it stands, is near its end or is
// gone — and where the road stands with it: whether the owner chose it to run on now, whether runs go
// out on it now, and how long a limit rest keeps it out of the walk.
//
// **The path is the whole of what is shown of a credential.** No token, no cookie and no part of a
// credential file's body is in this view, so nothing that renders it or carries it can put one on a
// screen: what the browser learns is where the login is kept and when it ends, which is exactly
// what the owner needs to sign it in again and nothing more.

export interface ClaudeAccountView {
  id: string;
  name: string;
  place: number;
  enabled: boolean;
  // How the credential is reached — a configuration directory, or the file a long-lived token sits
  // in — and the path it is reached by. Never the credential.
  credentialKind: ClaudeCredentialKind;
  credentialPath: string;
  login: LoginStanding;
  // The command that signs the login in again on the agency's machine, or null where no login is held there.
  loginCommand: string | null;
  // Whether its runs there go out on its token for the work nodes now.
  onToken: boolean;
  // The account's token for the work nodes where it is gone, never made or near its end, else null.
  nodeToken: NodeTokenNotice | null;
  // The command that makes that token, or null for an account that has none.
  nodeTokenCommand: string | null;
  // When the token kept apart for the work nodes ends, in seconds, or null where none is held.
  nodeTokenEndsAt: number | null;
  // When the login ends, in seconds, or null where it has no end to read — a login the CLI renews
  // for itself, or one whose file says nothing. Neither is a login that has ended.
  loginEndsAt: number | null;
  // An `api-key` account's secret, the name its key is saved under, and the workspace its requests are spent in; none
  // on every other kind. The key itself never reaches the console.
  keyFile?: string | null;
  workspace?: string | null;
  // How many roads of supervisors and agents name it; one named by any is not removed.
  roads?: number;
  // What an account paid by the request has left in money; none on every other.
  balance?: UsageBalance | null;
  // Until when, in seconds, a limit rest keeps this account out of the walk, or null where none does.
  restUntil: number | null;
  // The person the account belongs to, by their user id — a number as the agency writes it — or none for the
  // platform's (the agency's `docs/supply.md`, 「Owned supply」).
  userId?: number | string | null;
  // The organisation unit a platform account is given to, or none where it stands the platform's own.
  unitId?: number | null;
}

/** An account's token for the work nodes where there is something to tell of it, `endsAt` in seconds. */
export interface NodeTokenNotice {
  stands: "gone" | "missing" | "ending";
  endsAt: number | null;
}

/** How a login is standing: held nowhere on the agency's machine, answering, near its end, or gone. */
export type LoginStanding = "none" | "standing" | "ending" | "gone";

// The agency holds more than one Claude login, and each of them is an account: a name the owner gives it, an on/off,
// and where its credential is reached. Accounts are registered and never walked on their own: each road of an agent
// or a supervisor names the account it goes out on (the agency's `docs/cache-fallback.md`, 「The accounts are
// registered, never walked」), and everything a login owns — its sessions, its transcripts, its usage windows, its
// rest — belongs to the account rather than to the road.
//
// **What is kept is where a credential is, never a credential.** A row carries a path and
// nothing else: no token, no cookie and no part of a credential file's body crosses to the console.

// How a run reaches an account's login.
//
// - `directory` — the account names a configuration home of its own, and the CLI keeps that
//   login in that directory's `.credentials.json`. Two directories are two logins with nothing
//   shared.
// - `token` — the account names a file holding the long-lived token the CLI issues, handed to a
//   run as `CLAUDE_CODE_OAUTH_TOKEN`. Such a token stands for a year, carries no refresh of its
//   own and is inference-only, so it dies rather than lapsing.
// - `api-key` — the account names a configuration home and the secret an Anthropic API key is saved under, its
//   requests spent in its workspace where it names one; it holds no login and no usage window.
// - `endpoint` — the account is Claude Code run against another provider's endpoint, which this screen lists and
//   does not edit.
export type ClaudeCredentialKind = "directory" | "token" | "api-key" | "endpoint";
