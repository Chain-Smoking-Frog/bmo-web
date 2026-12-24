import { loginNumbers } from "#shared/claude-logins";
import { finiteNumber, nonEmptyText, recordOf } from "#shared/answer-values";

import type { components } from "@agency/client/schema";
import type { LoginRow } from "#shared/claude-logins";
import type { AccountUsage, ActiveUsage, AgentContext, AgentTokenUsage, HeadlineWindow, PersonUsage, PlatformUsage, RoadUsage, UsageBalance, UsageSource, UsageSourceMeter, UsageView } from "#shared/types";

type Schemas = components["schemas"];

// The usage view out of the agency's answers (docs/web.md, 「Usage in the title bar」; docs/boundary.md, 「Gaps the
// console meets」): the slot the chat runs on and the accounts' names from its fallback answer, each account's own
// window from its account list, and each worker's week from its usage. What an answer does not state stands as
// absent, never as a nought and never as another slot's figure.

type Held = Record<string, unknown>;

/** One window as the agency's headline pick states it, or none where the value is not one. */
export function headlineOf(value: unknown): HeadlineWindow | null {
  const window = recordOf(value);
  const name = nonEmptyText(window?.name);
  const utilization = finiteNumber(window?.utilization);

  if (window === null || name === null || utilization === null) return null;

  return {
    name,
    utilization,
    resetsAt: finiteNumber(window.resetsAt),
    durationMinutes: finiteNumber(window.durationMinutes),
    limitName: nonEmptyText(window.limitName)
  };
}

/** A balance as the agency answers it, or none where it states no amount and currency. */
export function balanceOf(value: unknown): UsageBalance | null {
  const balance = recordOf(value);
  const amount = typeof balance?.amount === "number" && Number.isFinite(balance.amount) ? balance.amount : null;
  const currency = nonEmptyText(balance?.currency);
  const seenAt = finiteNumber(balance?.seenAt);

  return amount === null || currency === null || seenAt === null ? null : { amount, currency, seenAt, requests: requestsOf(balance?.requests) };
}

// A request allowance as the agency answers it, or none where it states no figure of the three.
function requestsOf(value: unknown): UsageBalance["requests"] {
  const requests = recordOf(value);
  const used = finiteNumber(requests?.used);
  const limit = finiteNumber(requests?.limit);
  const left = finiteNumber(requests?.left);

  return used === null || limit === null || left === null ? null : { used, limit, left, scope: nonEmptyText(requests?.scope) };
}

/**
 * Each provider's own road that keeps a balance: a provider that is switched on, whose quota states a balance with
 * its currency and when it was seen, other than the provider the chat runs on, whose slot stands for it already.
 */
export function roadUsages(providers: readonly unknown[], active: ActiveUsage | null): RoadUsage[] {
  const roads: RoadUsage[] = [];

  for (const one of providers) {
    const provider = recordOf(one);
    const name = nonEmptyText(provider?.name);
    const quota = recordOf(provider?.quota);

    if (name === null || provider?.enabled === false || name === active?.provider) continue;

    const balance = balanceOf({ amount: quota?.balance, currency: quota?.currency, seenAt: quota?.balanceSeenAt, requests: quota?.requests });

    if (balance === null) continue;

    const label = nonEmptyText(provider?.label);

    if (label === null) throw new Error(`the agency's GET /providers answered no \`label\` for provider ${name}`);

    roads.push({ provider: name, label, balance });
  }

  return roads;
}

/** Each provider's label, by its name, as the agency's GET /providers gives it. */
export function providerLabels(providers: readonly unknown[]): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();

  for (const one of providers) {
    const name = nonEmptyText(recordOf(one)?.name);
    const label = nonEmptyText(recordOf(one)?.label);

    if (name !== null && label !== null) labels.set(name, label);
  }

  return labels;
}

// The label a provider stands under, which the agency's provider list gives every provider it serves.
function labelOf(labels: ReadonlyMap<string, string>, provider: string): string {
  const label = labels.get(provider);

  if (label === undefined) throw new Error(`the agency's GET /providers answered no \`label\` for provider ${provider}`);

  return label;
}

/** Each account's name, by its id, as the fallback names its Claude accounts. */
function accountNames(fallback: Held | null): Map<string, string> {
  const names = new Map<string, string>();

  for (const account of Array.isArray(fallback?.accounts) ? fallback.accounts : []) {
    const id = nonEmptyText(recordOf(account)?.id);
    const name = nonEmptyText(recordOf(account)?.name);

    if (id !== null && name !== null) names.set(id, name);
  }

  return names;
}

/**
 * Every Claude login the fallback answer states, each with the account it belongs to. The answer is the whole list
 * the reader is told of — the panel leaves an account the owner switched off out of its groups, and the number still
 * counts it — so it is what a login's number is counted over, wherever the figures are read from.
 */
function loginRows(fallback: Held | null): LoginRow[] {
  const rows: LoginRow[] = [];

  for (const account of Array.isArray(fallback?.accounts) ? fallback.accounts : []) {
    const one = recordOf(account);
    const id = nonEmptyText(one?.id);
    const name = nonEmptyText(one?.name);

    if (id === null || name === null) continue;

    rows.push({
      id,
      name,
      // Absent where the answer states no owner, which is not the same as the platform's own.
      ...(one?.userId === undefined ? {} : { userId: one.userId === null ? null : String(one.userId) })
    });
  }

  return rows;
}

/**
 * The slot the chat runs on: the provider the chat agent runs on, which is the default answerer's own `provider`
 * where it is named, with the login and windows the fallback answer states for that provider; none where neither
 * names a provider. A provider the fallback's slot is not on stands with no login and no window, never another
 * provider's figures.
 */
export function activeUsage(answer: unknown, labels: ReadonlyMap<string, string>, chatProvider: string | null = null): ActiveUsage | null {
  const fallback = recordOf(answer);
  const named = recordOf(fallback?.active);
  const active = named !== null && (chatProvider === null || nonEmptyText(named.provider) === chatProvider) ? named : null;
  const provider = nonEmptyText(active?.provider) ?? chatProvider;

  if (provider === null) return null;

  if (active === null) {
    return { provider, label: labelOf(labels, provider), account: null, accountName: null, loginNumber: null, logins: 0, session: null, week: null, balance: null };
  }

  const account = nonEmptyText(active.account);

  return {
    provider,
    label: labelOf(labels, provider),
    account,
    accountName: account === null ? null : slotAccountName(active, account),
    loginNumber: account === null ? null : (loginNumbers(loginRows(fallback)).get(account) ?? null),
    logins: finiteNumber(active.accounts) ?? 0,
    session: headlineOf(active.session),
    week: headlineOf(active.week),
    balance: balanceOf(active.balance)
  };
}

// The name of the login the slot goes out on, which the agency answers beside the login itself.
function slotAccountName(active: Held, account: string): string {
  const name = nonEmptyText(active.accountName);

  if (name === null) throw new Error(`the agency's GET /fallback answered no \`active.accountName\` for account ${account}`);

  return name;
}

/** The accounts the fallback says the owner switched off, by id; one it does not say of is on. */
function accountsOff(fallback: Held | null): Set<string> {
  const off = new Set<string>();

  for (const account of Array.isArray(fallback?.accounts) ? fallback.accounts : []) {
    const id = nonEmptyText(recordOf(account)?.id);

    if (id !== null && recordOf(account)?.enabled === false) off.add(id);
  }

  return off;
}

/**
 * Every account the agency lists that is switched on, on a provider that is switched on, in its order, each with its
 * own windows and no other's: `providersOff` names the providers the owner switched off. An account the fallback
 * answer does not name is refused, since its name is read from there.
 */
export function accountUsages(
  answer: unknown,
  accounts: readonly Schemas["Account"][],
  labels: ReadonlyMap<string, string>,
  providersOff: ReadonlySet<string> = new Set()
): AccountUsage[] {
  const fallback = recordOf(answer);
  const names = accountNames(fallback);
  const numbers = loginNumbers(loginRows(fallback));
  const off = accountsOff(fallback);

  return accounts.filter((account) => !off.has(account.id) && !providersOff.has(account.provider)).map((account) => {
    const name = names.get(account.id);

    if (name === undefined) throw new Error(`the agency's GET /fallback answered no account ${account.id}, which GET /accounts lists`);

    return {
      id: account.id,
      name,
      loginNumber: numbers.get(account.id) ?? null,
      provider: account.provider,
      label: labelOf(labels, account.provider),
      session: headlineOf(account.session),
      week: headlineOf(account.week),
      balance: balanceOf(account.balance)
    };
  });
}

interface UsageGroup {
  key: string;
  tokens: number;
  jobs: number;
  contextTokens: number | null;
  // What the group's jobs spent apart, summed over the jobs that reported it, and what the rest spent whole.
  split: Pick<AgentTokenUsage, "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens" | "unsplitRuns" | "unsplitTokens">;
}

// What a group spent apart and whole. The agency answers both unsplit figures on every group; a group that names
// neither is refused, naming the field.
function splitOf(group: Held, key: string): UsageGroup["split"] {
  const unsplitRuns = finiteNumber(group.unsplitJobs);
  const unsplitTokens = finiteNumber(group.unsplitTokens);

  if (unsplitRuns === null) throw new Error(`the agency's GET /usage answered no \`unsplitJobs\` for group ${key}`);
  if (unsplitTokens === null) throw new Error(`the agency's GET /usage answered no \`unsplitTokens\` for group ${key}`);

  return {
    inputTokens: finiteNumber(group.inputTokens),
    outputTokens: finiteNumber(group.outputTokens),
    cacheReadTokens: finiteNumber(group.cacheReadTokens),
    cacheWriteTokens: finiteNumber(group.cacheWriteTokens),
    unsplitRuns,
    unsplitTokens
  };
}

function groupOf(value: unknown): UsageGroup | null {
  const group = recordOf(value);
  const key = nonEmptyText(group?.key);

  if (group === null || key === null) return null;

  const tokens = finiteNumber(group.tokens) ?? 0;
  const jobs = finiteNumber(group.jobs) ?? 0;

  return { key, tokens, jobs, contextTokens: finiteNumber(group.contextTokens), split: splitOf(group, key) };
}

/**
 * Each worker's week, where its jobs carry a figure. A worker whose jobs carry no tokens is one the agency recorded
 * none for, and it stands absent rather than as having spent nothing. The four kinds are the agency's sums over the
 * jobs that reported their spend apart, and what the other jobs spent stands as not split.
 */
export function workerUsages(usage: Schemas["Usage"]): AgentTokenUsage[] {
  return usage.groups.flatMap((value) => {
    const group = groupOf(value);

    return group === null || group.tokens <= 0 ? [] : [{ agent: group.key, tokens: group.tokens, runs: group.jobs, ...group.split }];
  });
}

/** What each worker's sessions carry now, where the agency counts it. */
export function workerContexts(usage: Schemas["Usage"]): AgentContext[] {
  return usage.groups.flatMap((value) => {
    const group = groupOf(value);

    return group === null || group.contextTokens === null ? [] : [{ agent: group.key, contextTokens: group.contextTokens }];
  });
}

/** What anyone reads as their own usage in the title bar (docs/web.md, 「Usage in the title bar」): their own logins
 * alone, as the agency answers a person's `owned` read, the first of them standing as the slot their own work goes out
 * on, and no other account, no worker's spend and no road of the platform's. */
export function personUsageView(fallback: unknown, accounts: readonly Schemas["Account"][], labels: ReadonlyMap<string, string>): UsageView {
  const own = accountUsages(fallback, accounts, labels);
  const first = own[0];

  return {
    active:
      first === undefined
        ? null
        : { provider: first.provider, label: first.label, account: first.id, accountName: first.name, loginNumber: first.loginNumber, logins: own.length, session: first.session, week: first.week, balance: first.balance },
    roads: [],
    accounts: own,
    agents: [],
    contexts: [],
    platform: null,
    people: []
  };
}

// The person an account belongs to, by their user id; null for the platform's own, which no person owns.
function ownerOf(account: { userId?: unknown }): string | null {
  return account.userId === null || account.userId === undefined ? null : String(account.userId);
}

/**
 * Each person's own accounts, one entry a person. Their names and numbers are read off their own rows of the fallback
 * answer alone, so a login is numbered as its owner reads it.
 */
export function peopleUsages(
  fallback: unknown,
  accounts: readonly Schemas["Account"][],
  labels: ReadonlyMap<string, string>,
  providersOff: ReadonlySet<string> = new Set()
): PersonUsage[] {
  const answer = recordOf(fallback);
  const rows = (Array.isArray(answer?.accounts) ? answer.accounts : []) as readonly { userId?: unknown }[];
  const owned = Map.groupBy(accounts.filter((account) => ownerOf(account) !== null), (account) => ownerOf(account)!);

  return [...owned].map(([user, theirs]) => ({
    user,
    accounts: accountUsages({ ...answer, accounts: rows.filter((row) => ownerOf(row) === user) }, theirs, labels, providersOff)
  }));
}

/** The platform's supply out of the platform's answers, the provider the chat agent runs on and the providers switched
 * off. */
export function platformUsage(
  fallback: unknown,
  accounts: readonly Schemas["Account"][],
  labels: ReadonlyMap<string, string>,
  chatProvider: string | null = null,
  providersOff: ReadonlySet<string> = new Set(),
  providers: readonly unknown[] = []
): PlatformUsage {
  const active = activeUsage(fallback, labels, chatProvider);

  return {
    active,
    roads: roadUsages(providers, active),
    // An account no person owns is the platform's own; each person's logins are theirs.
    accounts: accountUsages(fallback, accounts.filter((account) => ownerOf(account) === null), labels, providersOff)
  };
}

// A figure a meter states, which may be absent; a nought stands as a nought.
function figureOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** One meter as the agency answers it, or none where it states no name and no figure used. */
export function sourceMeterOf(value: unknown): UsageSourceMeter | null {
  const meter = recordOf(value);
  const name = nonEmptyText(meter?.name);
  const used = figureOf(meter?.used);

  if (meter === null || name === null || used === null) return null;

  return { name, used, limit: figureOf(meter.limit), remaining: figureOf(meter.remaining), unit: nonEmptyText(meter.unit), resetsAt: finiteNumber(meter.resetsAt) };
}

/**
 * The signed-in person's own usage sources as the agency answers them (its `docs/usage-sources.md`), each with the
 * meters its last reading stated; a row the answer does not state whole stands nowhere.
 */
export function usageSources(items: readonly unknown[]): UsageSource[] {
  const sources: UsageSource[] = [];

  for (const one of items) {
    const source = recordOf(one);
    const id = finiteNumber(source?.id);
    const name = nonEmptyText(source?.name);
    const url = nonEmptyText(source?.url);

    if (source === null || id === null || name === null || url === null) continue;

    sources.push({
      id,
      name,
      url,
      secret: nonEmptyText(source.secret),
      enabled: source.enabled !== false,
      meters: (Array.isArray(source.meters) ? source.meters : []).map(sourceMeterOf).filter((meter): meter is UsageSourceMeter => meter !== null),
      readAt: finiteNumber(source.readAt),
      failure: nonEmptyText(source.failure),
      failedAt: finiteNumber(source.failedAt)
    });
  }

  return sources;
}
