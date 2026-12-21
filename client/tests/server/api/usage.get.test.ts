import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf, testerAdministers } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { UsageView } from "../../../apps/web/shared/types";

// The tester signed in is a platform administrator, as the relation store answers it.
testerAdministers();

// The usage view as the agency answers it: the reader's own logins out of the fallback and the account list read
// `owned`, and for the administrator the platform's part apart: the fallback for the slot the chat runs on and the
// accounts' names, the account list for each account's window, and the usage grouped by worker over the last week.
// The fallback and the account list are read for the person signed in, and every other read as the deployment's own
// (docs/boundary.md, 「Calls the console makes」).

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession"]);

let empty = false;
// The provider the default answerer runs on now, which is the provider the chat runs on.
let chatProvider = "provider-x";

// Whether a read asks for the reader's own accounts alone.
const owned = (path: string): boolean => new URL(`http://unit${path}`).searchParams.get("owned") === "true";

const agency = standIn("AGENCY", (call) => {
  if (call.path.startsWith("/fallback") && owned(call.path)) {
    return answer(empty ? { answering: false } : { answering: false, active: null, accounts: [{ id: "own", name: "u1-claude-01", userId: 1 }] });
  }

  if (call.path.startsWith("/accounts") && owned(call.path)) {
    return answer({
      items: empty
        ? []
        : [{ id: "own", provider: "claude-code", userName: 1, held: true, home: "/logins/own", window: null, restUntil: null, credentialKind: "directory", endpointUrl: null, keyFile: null, models: null, basePrompt: null }],
      more: false
    });
  }

  if (call.path.startsWith("/fallback")) {
    return answer(
      empty
        ? { answering: false }
        : {
            answering: true,
            active: { provider: "provider-x", account: null, accountName: "Provider X", accounts: 0, session: null, week: null },
            accounts: [{ id: "a", name: "Account A" }, { id: "personal", name: "u7-claude-01", userId: 7 }]
          }
    );
  }

  if (call.path.startsWith("/supervisors")) {
    return answer({ items: empty ? [] : [{ name: "agent-a", provider: chatProvider }, { name: "agent-b", provider: "provider-z" }], more: false });
  }

  if (call.path.startsWith("/accounts")) {
    return answer({
      items: empty
        ? []
        : [
            { id: "a", provider: "claude-code", userName: null, held: true, home: "/logins/a", window: null, restUntil: null, credentialKind: "directory", endpointUrl: null, keyFile: null, models: null, basePrompt: null },
            { id: "personal", provider: "claude-code", userName: 1, userId: 7, held: true, home: "/logins/personal", window: null, restUntil: null, credentialKind: "directory", endpointUrl: null, keyFile: null, models: null, basePrompt: null }
          ],
      more: false
    });
  }

  // Every provider the answers stand on, under its label; provider-y keeps a balance on its own road.
  if (call.path.startsWith("/providers")) {
    return answer({
      items: empty
        ? []
        : [
            { name: "provider-x", enabled: true, label: "Provider X" },
            {
              name: "provider-y",
              enabled: true,
              label: "Provider Y",
              quota: { balance: 12.5, currency: "USD", balanceSeenAt: 1_700_000_000, requests: null }
            },
            { name: "provider-z", enabled: true, label: "Provider Z" },
            { name: "claude-code", enabled: true, label: "Claude Code" }
          ]
    });
  }

  // One checkout spent nothing; the other spent 1,000 tokens over three jobs, two of which reported their spend apart.
  return answer({
    groups: empty
      ? []
      : [
          { key: "agent-b", tokens: 1000, jobs: 3, firstAt: 1, lastAt: 2, contextTokens: null, inputTokens: 10, outputTokens: 90, cacheReadTokens: 800, cacheWriteTokens: 50, unsplitJobs: 1, unsplitTokens: 50 },
          { key: "agent-a", tokens: 0, jobs: 4, firstAt: 1, lastAt: 2, contextTokens: null, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, unsplitJobs: 0, unsplitTokens: 0 }
        ],
    after: 0,
    before: 1
  });
}, { headers: true });

// The supervisor the receiver's default answerer setting names.
standIn("RECEIVER", (call) => (call.path === "/default-answerer" ? answer({ supervisor: "agent-a" }) : answer({ code: "no-route", error: "no route" }, 404)));

const handler = await routeOf<UsageView>(import("../../../apps/web/server/api/usage.get"));

// The week the stand-in's spending checkout comes to.
const WEEK_B = {
  agent: "agent-b",
  tokens: 1000,
  runs: 3,
  inputTokens: 10,
  outputTokens: 90,
  cacheReadTokens: 800,
  cacheWriteTokens: 50,
  unsplitRuns: 1,
  unsplitTokens: 50
};

// The road provider-y keeps a balance on, as the agency's provider list answers it.
const ROAD_Y = { provider: "provider-y", label: "Provider Y", balance: { amount: 12.5, currency: "USD", seenAt: 1_700_000_000, requests: null } };

describe("the usage view", () => {
  // The administrator's own logins stand alone, as every person's do, and their panel adds the provider roads that
  // keep a balance; the platform's slot and every account stand apart for the platform screens.
  test("stands the administrator's own logins alone, adds the roads that keep a balance, and the platform's slot and every account apart", async () => {
    empty = false;

    const view = (await asked(handler, {})).answer;

    expect(view?.accounts.map((one) => one.id)).toEqual(["own"]);
    expect(view).toMatchObject({
      roads: [ROAD_Y],
      contexts: [],
      platform: {
        active: { provider: "provider-x", label: "Provider X", account: null, accountName: null, logins: 0, session: null, week: null, balance: null },
        roads: [ROAD_Y],
        accounts: [{ id: "a", name: "Account A", provider: "claude-code", label: "Claude Code", session: null, week: null, balance: null }]
      }
    });
    expect(view?.platform?.accounts.map((one) => one.id)).toEqual(["a"]);
    expect(view?.people.map((person) => [person.user, person.accounts.map((one) => one.id)])).toEqual([["7", ["personal"]]]);
  });

  // The panel's first slot is the administrator's own login, so a balance provider is no slot of the panel's and
  // stays in the administrator's roads even when the chat runs on it.
  test("keeps a balance provider in the administrator's roads even when the chat runs on it", async () => {
    empty = false;
    chatProvider = "provider-y";

    try {
      const view = (await asked(handler, {})).answer;

      expect(view?.roads).toEqual([ROAD_Y]);
      expect(view?.platform?.roads).toEqual([]);
    } finally {
      chatProvider = "provider-x";
    }
  });

  test("reads each checkout's week apart into the four kinds, with what the rest spent whole", async () => {
    empty = false;

    expect((await asked(handler, {})).answer?.agents).toEqual([WEEK_B]);
  });

  test("follows the provider the default answerer runs on, borrowing no window of the fallback's other slot", async () => {
    empty = false;
    chatProvider = "provider-y";

    try {
      expect((await asked(handler, {})).answer?.platform?.active).toEqual({
        provider: "provider-y", label: "Provider Y", account: null, accountName: null, loginNumber: null, logins: 0, session: null, week: null, balance: null
      });
    } finally {
      chatProvider = "provider-x";
    }
  });

  test("asks the usage grouped by worker over the last week", async () => {
    empty = false;
    const before = Date.now();

    await asked(handler, {});

    const usage = agency.asked.findLast((call) => call.path.startsWith("/usage"));
    const query = new URL(`http://unit${usage?.path ?? ""}`).searchParams;

    expect(query.get("groupBy")).toBe("agent");
    expect(Number(query.get("after"))).toBeGreaterThanOrEqual(before - 7 * 24 * 60 * 60 * 1000 - 1000);
    expect(Number(query.get("after"))).toBeLessThanOrEqual(Date.now() - 7 * 24 * 60 * 60 * 1000);
  });

  test("with nothing to name stands empty", async () => {
    empty = true;

    expect((await asked(handler, {})).answer).toEqual({
      active: null,
      roads: [],
      accounts: [],
      agents: [],
      contexts: [],
      platform: { active: null, roads: [], accounts: [] },
      people: []
    });
  });

  // A member reads their own logins alone, as the agency answers a person's `owned` read (docs/web.md, 「Usage in the
  // title bar」): the fallback and the accounts are read as the member, and nothing of the platform's is read for them
  // at all.
  test("reads the fallback and the accounts as the member signed in, and nothing of the platform's", async () => {
    empty = false;
    globals.requireUserSession = async () => ({ sid: "session-a", user: { id: 12, name: "member-d" }, administrator: false });
    agency.asked.length = 0;

    const view = (await asked(handler, {})).answer;

    const owners = (prefix: string) =>
      agency.asked.filter((call) => call.path.startsWith(prefix)).map((call) => ({ key: call.headers?.["owner-key"], role: call.headers?.["owner-role"] }));
    const member = [{ key: "12", role: "member" }];

    expect({ fallback: owners("/fallback"), accounts: owners("/accounts"), supervisors: owners("/supervisors"), usage: owners("/usage") }).toEqual({
      fallback: member,
      accounts: member,
      supervisors: [],
      usage: []
    });
    // No worker's spend, no road of the platform's, and the slot is the first of the logins the agency answered them.
    expect([view?.agents, view?.roads, view?.platform, view?.people]).toEqual([[], [], null, []]);
    // Beside its own reads, the provider list is read for the labels the providers stand under, which are nobody's own.
    expect(agency.asked.filter((call) => !call.path.startsWith("/providers")).every((call) => owned(call.path))).toBe(true);
    expect(view?.active?.account ?? null).toBe(view?.accounts[0]?.id ?? null);
  });
});
