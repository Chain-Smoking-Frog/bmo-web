import { describe, expect, test } from "bun:test";

import { accountUsages, activeUsage, headlineOf, personUsageView, peopleUsages, platformUsage, providerLabels, roadUsages, workerContexts, workerUsages } from "../../../apps/web/server/utils/usage";

// An entry of the agency's account list, as the mapping takes it.
type Account = Parameters<typeof accountUsages>[1][number];

// The usage view out of the agency's answers: the slot the chat runs on and the accounts' names from its fallback
// answer, each account's own windows from its account list, and each worker's week from its usage. What an answer
// does not state stands absent, never as a nought and never as another slot's figure.

function account(id: string, windows: Pick<Account, "session" | "week"> = { session: null, week: null }): Account {
  return {
    id,
    provider: "claude-code",
    userName: null,
    held: true,
    home: `/logins/${id}`,
    window: null,
    ...windows,
    balance: null,
    restUntil: null,
    credentialKind: "directory",
    endpointUrl: null,
    keyFile: null,
    models: null,
    basePrompt: null,
    userId: null,
    node: null
  };
}

const session = { name: "five_hour", account: "a", mode: "claude-code", utilization: 0.3, resetsAt: 1_800_000_000, seenAt: 1, durationMinutes: 300, limitName: null };
const week = { ...session, name: "seven_day", utilization: 0.6, durationMinutes: 10_080 };

// An account's own session at the share given, and its week where one is given.
function windows(sessionShare: number, weekShare: number | null = null): Pick<Account, "session" | "week"> {
  return { session: { ...session, utilization: sessionShare }, week: weekShare === null ? null : { ...week, utilization: weekShare } };
}

// The labels the agency's provider list gives the providers these answers stand on.
const labels = providerLabels([
  { name: "provider-x", enabled: true, label: "Provider X" },
  { name: "claude-code", enabled: true, label: "Claude Code" }
]);

function fallback(active: unknown): unknown {
  return {
    answering: true,
    active,
    accounts: [
      { id: "a", name: "Account A", place: 1 },
      { id: "b", name: "Account B", place: 2 }
    ]
  };
}

const onClaude = { provider: "claude-code", account: "a", accountName: "Account A", accounts: 2, session, week };
const onOther = { provider: "provider-x", account: null, accountName: "Provider X", accounts: 0, session: null, week: null };

describe("the slot the chat runs on", () => {
  test("is the fallback answer's, its provider under the roads' label and its login named", () => {
    expect(activeUsage(fallback(onClaude), labels)).toEqual({
      provider: "claude-code",
      label: "Claude Code",
      account: "a",
      accountName: "Account A",
      loginNumber: null,
      logins: 2,
      session: { name: "five_hour", utilization: 0.3, resetsAt: 1_800_000_000, durationMinutes: 300, limitName: null },
      week: { name: "seven_day", utilization: 0.6, resetsAt: 1_800_000_000, durationMinutes: 10_080, limitName: null },
      balance: null
    });
  });

  test("on a provider with no login it names no login and states no window", () => {
    expect(activeUsage(fallback(onOther), labels)).toMatchObject({ provider: "provider-x", label: "Provider X", account: null, accountName: null, logins: 0, session: null, week: null });
  });

  test("on a provider paid by the request it carries the balance the agency read, and none it cannot read", () => {
    const paid = { ...onOther, balance: { amount: 25.6, currency: "USD", seenAt: 1_800_000_000 } };

    expect(activeUsage(fallback(paid), labels)?.balance).toEqual({ amount: 25.6, currency: "USD", seenAt: 1_800_000_000, requests: null });
    expect(activeUsage(fallback({ ...onOther, balance: { amount: "lots" } }), labels)?.balance).toBeNull();
  });

  test("refuses a login the answer names without its name, saying which field is missing", () => {
    expect(() => activeUsage(fallback({ ...onClaude, accountName: "" }), labels)).toThrow("answered no `active.accountName` for account a");
  });

  test("is none where the answer names none, or names it in no shape it can be read in", () => {
    expect(activeUsage({ answering: false }, labels)).toBeNull();
    expect(activeUsage(fallback(null), labels)).toBeNull();
    expect(activeUsage(fallback({ provider: 7 }), labels)).toBeNull();
    expect(activeUsage(null, labels)).toBeNull();
  });

  test("a window in no shape it can be read in is none, not a nought", () => {
    expect(headlineOf({ name: "five_hour" })).toBeNull();
    expect(headlineOf({ utilization: 0.2 })).toBeNull();
    expect(headlineOf("five_hour")).toBeNull();
  });
});

// Everyone reads their own logins alone, an administrator included (docs/web.md, 「Usage in the title bar」): the agency
// answers them their own, the first standing as the slot their work goes out on, and nothing of the platform's.
describe("a person's own usage", () => {
  test("stands their own logins, the first as their slot with its windows, and no worker, road or other slot", () => {
    // A person's fallback answer names no slot of the platform's and lists their own logins alone.
    const answer = { active: null, accounts: [{ id: "own-1", name: "My login", place: 1 }] };
    const view = personUsageView(answer, [account("own-1", windows(0.42, 0.99))], labels);

    expect(view.active).toMatchObject({ provider: "claude-code", label: "Claude Code", account: "own-1", accountName: "My login", logins: 1 });
    expect(view.active?.session?.utilization).toBe(0.42);
    expect(view.active?.week?.utilization).toBe(0.99);
    expect(view.accounts.map((one) => one.id)).toEqual(["own-1"]);
    expect([view.roads, view.agents, view.contexts, view.platform]).toEqual([[], [], [], null]);
  });

  test("names no slot where the person holds no login", () => {
    expect(personUsageView({ active: null, accounts: [] }, [], labels)).toEqual({ active: null, roads: [], accounts: [], agents: [], contexts: [], platform: null, people: [] });
  });
});

describe("each account's windows", () => {
  test("stand in the agency's order under their names, each with its own windows and never the slot's", () => {
    const accounts = accountUsages(fallback(onClaude), [account("a"), account("b", windows(0.9))], labels);

    expect(accounts.map((one) => [one.id, one.name, one.label, one.session?.utilization ?? null, one.week?.utilization ?? null])).toEqual([
      ["a", "Account A", "Claude Code", null, null],
      ["b", "Account B", "Claude Code", 0.9, null]
    ]);
  });

  test("none borrows a figure while the chat runs on a provider with no login", () => {
    const accounts = accountUsages(fallback(onOther), [account("a"), account("b")], labels);

    expect(accounts.map((one) => [one.session, one.week])).toEqual([
      [null, null],
      [null, null]
    ]);
  });

  test("an account the owner switched off is left out, and so is every account of a provider switched off", () => {
    const answer = { accounts: [{ id: "a", name: "Account A", enabled: true }, { id: "b", name: "Account B", enabled: false }, { id: "c", name: "Account C" }] };

    expect(accountUsages(answer, [account("a"), account("b"), account("c")], labels).map((one) => one.id)).toEqual(["a", "c"]);
    expect(accountUsages(answer, [account("a"), account("b"), account("c")], labels, new Set(["claude-code"]))).toEqual([]);
    expect(accountUsages(answer, [account("a")], labels, new Set(["provider-x"])).map((one) => one.id)).toEqual(["a"]);
    expect(platformUsage(answer, [account("a"), account("b")], labels, null, new Set()).accounts.map((one) => one.id)).toEqual(["a"]);
  });

  // The number the screen gives a login is counted once over every login the reader is told of, so no two read alike —
  // a login whose figures are left out is counted all the same, so the number never moves with the panel (docs/web.md,
  // 「System and organisation」, the supply tab).
  test("each account carries the number the list counts it as", () => {
    const answer = {
            active: { provider: "claude-code", account: "p3", accountName: "claude-07", accounts: 4 },
      accounts: [
        { id: "p1", name: "claude-01", enabled: true, userId: null },
        { id: "p2", name: "claude-05", enabled: false, userId: null },
        { id: "p3", name: "claude-07", enabled: true, userId: null },
        { id: "o1", name: "claude-03", enabled: true, userId: 4 }
      ]
    };
    const accounts = accountUsages(answer, [account("p1"), account("p2"), account("p3"), account("o1")], labels);

    expect(accounts.map((one) => [one.id, one.name, one.loginNumber])).toEqual([
      ["p1", "claude-01", 1],
      ["p3", "claude-07", 3],
      ["o1", "claude-03", 4]
    ]);
    expect(activeUsage(answer, labels)?.loginNumber).toBe(3);
  });

  test("a login whose name numbers nothing is numbered as nothing, and one whose owner is untold by its place", () => {
    const answer = {
            accounts: [
        { id: "untold", name: "claude-02", enabled: true },
        { id: "hand", name: "work-machine", enabled: true, userId: null }
      ]
    };

    expect(accountUsages(answer, [account("untold"), account("hand")], labels).map((one) => one.loginNumber)).toEqual([1, null]);
  });

  test("an account on a provider the provider list gives no label is refused, naming the provider", () => {
    expect(() => accountUsages(fallback(onClaude), [account("a")], new Map())).toThrow("answered no `label` for provider claude-code");
  });

  test("an account the fallback does not name is refused, naming the account", () => {
    expect(() => accountUsages({ accounts: [] }, [account("c")], labels)).toThrow("answered no account c, which GET /accounts lists");
  });
});

describe("each worker's week", () => {
  const unsplit = (tokens: number, jobs: number) => ({
    tokens, jobs, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, unsplitJobs: jobs, unsplitTokens: tokens, costUsd: null
  });
  const usage = {
    groups: [
      { key: "agent-a", ...unsplit(120_000, 3), firstAt: 1, lastAt: 2, contextTokens: 40_000 },
      { key: "agent-b", ...unsplit(0, 14), firstAt: 1, lastAt: 2, contextTokens: null },
      { key: "", ...unsplit(5, 1), firstAt: 1, lastAt: 2, contextTokens: null }
    ],
    after: 0,
    before: 1
  };

  test("is the tokens its jobs carry where they carry any, wholly not split where the agency names no kinds", () => {
    expect(workerUsages(usage)).toEqual([
      {
        agent: "agent-a",
        tokens: 120_000,
        runs: 3,
        inputTokens: null,
        outputTokens: null,
        cacheReadTokens: null,
        cacheWriteTokens: null,
        unsplitRuns: 3,
        unsplitTokens: 120_000
      }
    ]);
  });

  test("refuses a group that names no unsplit figures, saying which field is missing", () => {
    const group: (typeof usage.groups)[number] = { key: "agent-a", ...unsplit(5, 1), firstAt: 1, lastAt: 2, contextTokens: null };
    Reflect.deleteProperty(group, "unsplitJobs");

    expect(() => workerUsages({ ...usage, groups: [group] })).toThrow("answered no `unsplitJobs` for group agent-a");
  });

  test("and what its sessions carry, where the agency counts it", () => {
    expect(workerContexts(usage)).toEqual([{ agent: "agent-a", contextTokens: 40_000 }]);
  });
});

describe("a provider's own road", () => {
  const road = (over: Record<string, unknown> = {}) => ({
    name: "provider-y",
    label: "Provider Y",
    enabled: true,
    quota: { has: true, balance: 9.55, currency: "USD", balanceSeenAt: 1_800_000_000, requests: { used: 12, limit: 1000, left: 988, scope: "free-models" } },
    ...over
  });

  test("that is switched on and keeps a balance stands with it and the request allowance read beside it", () => {
    expect(roadUsages([road()], null)).toEqual([
      { provider: "provider-y", label: "Provider Y", balance: { amount: 9.55, currency: "USD", seenAt: 1_800_000_000, requests: { used: 12, limit: 1000, left: 988, scope: "free-models" } } }
    ]);
    expect(roadUsages([road({ quota: { has: true, balance: 3, currency: "USD", balanceSeenAt: 5 } })], null)[0]?.balance.requests).toBeNull();
    expect(roadUsages([road({ quota: { has: true, balance: 3, currency: "USD", balanceSeenAt: 5, requests: { used: 1, limit: 2 } } })], null)[0]?.balance.requests).toBeNull();
  });

  test("is left out where it is switched off, keeps no balance, or is the slot the chat runs on", () => {
    const active = { provider: "provider-y", label: "Provider Y", account: null, accountName: null, loginNumber: null, logins: 0, session: null, week: null, balance: null };

    expect(roadUsages([road({ enabled: false })], null)).toEqual([]);
    expect(roadUsages([road({ quota: { has: true, balance: null } })], null)).toEqual([]);
    expect(roadUsages([road({ quota: { has: true, balance: 3 } })], null)).toEqual([]);
    expect(roadUsages([road()], active)).toEqual([]);
    expect(roadUsages([null, "provider-y", {}], null)).toEqual([]);
  });

  test("that keeps a balance but answers no label is refused, naming the provider", () => {
    expect(() => roadUsages([road({ label: "" })], null)).toThrow("answered no `label` for provider provider-y");
  });
});

describe("each person's own logins", () => {
  test("stand a person at a time, numbered within their own, and none of the platform's", () => {
    const rows = [["shared", "claude-01", null], ["a1", "claude-02", 7], ["b1", "claude-03", 9], ["a2", "claude-04", 7]] as const;
    const fallback = { answering: false, accounts: rows.map(([id, name, userId]) => ({ id, name, userId })) };
    const people = peopleUsages(fallback, rows.map(([id, , userId]) => ({ ...account(id), userId })), labels);

    expect(people.map((person) => [person.user, person.accounts.map((one) => [one.id, one.loginNumber])])).toEqual([
      ["7", [["a1", 1], ["a2", 2]]],
      ["9", [["b1", 1]]]
    ]);
  });
});

describe("the platform's supply", () => {
  test("with nothing answered is empty, and says nothing of any figure", () => {
    expect(platformUsage({ answering: false }, [], labels)).toEqual({ active: null, roads: [], accounts: [] });
  });

  test("holds the accounts no person owns alone", () => {
    const fallback = { answering: false, accounts: [{ id: "shared", name: "claude-01" }, { id: "personal", name: "u7-claude-01", userId: 7 }] };

    expect(platformUsage(fallback, [{ ...account("shared"), userId: null }, { ...account("personal"), userId: 7 }], labels).accounts.map((one) => one.id)).toEqual(["shared"]);
  });
});
