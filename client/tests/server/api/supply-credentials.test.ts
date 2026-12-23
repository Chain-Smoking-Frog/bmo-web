import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { nameCredentials, readCredentials } from "../../../apps/web/server/utils/road-credentials";

import type { SupplyRow, SupplyTable } from "../../../apps/web/shared/supply-credentials";
import type { RouteEvent } from "../../support/nitro";

// The supply screens' one table (docs/web.md, the supply sections): what each reader may do to each row, as the agency
// answers them the unit's supply, the platform's rows for the administrator alone, and no secret's value anywhere.

const ADMIN = 1;
const HEAD = 7001;
const MEMBER = 7002;
const LOOKER = 7003;
const UNIT = 21;
const EMPTY_UNIT = 22;

const account = (id: string, more: Record<string, unknown>) => ({
  id,
  name: id,
  place: 1,
  enabled: true,
  credentialKind: "directory",
  credentialPath: `/homes/${id}`,
  login: "standing",
  loginEndsAt: null,
  restUntil: null,
  keyFile: null,
  userId: null,
  unitId: null,
  roads: 0,
  value: "never-shown",
  ...more
});

const held = (reference: string, owner: "person" | "unit", more: Record<string, unknown> = {}) => ({
  reference,
  provider: reference.startsWith("key:") ? "codex" : "claude-code",
  kind: reference.startsWith("key:") ? "key" : "directory",
  name: reference.startsWith("key:") ? null : reference,
  place: 1,
  state: "open",
  owner,
  ownerAccount: owner === "person" ? HEAD : null,
  ownerUnit: owner === "unit" ? UNIT : null,
  closed: null,
  ...more
});

const quota = (more: Record<string, unknown> = {}) => ({ has: true, balance: null, requests: null, ...more });
const spentQuota = (left: number) => quota({ has: false, balance: -0.2, requests: { used: 0, limit: 1000, left, scope: "free-models" } });
const provider = (name: string, more: Record<string, unknown>) => ({ name, enabled: true, keyFile: `${name}-key`, quota: quota(), ...more });

const PERSON_ROWS = [held("mine", "person"), held("key:1", "person"), held("key:2", "person"), held("key:5", "unit")];
const UNIT_ITEMS = [{ id: "key-5", road: "codex", secret: "team-key", enabled: true, refusedAt: null }];

standIn("WEB_SERVER", (call) => {
  if (call.path === "/relations/check") return answer({ allowed: (call.body as { subject?: string } | null)?.subject === `user:${ADMIN}` });
  if (/^\/users\/\d+\/sections/.test(call.path)) return answer({ sections: [{ section: "account", read: true, write: !call.path.startsWith(`/users/${LOOKER}/`) }] });
  if (/^\/users\/\d+\/secrets/.test(call.path)) return answer({ secrets: ["openrouter-key", "deepseek-key", "anthropic-api-key"].map((name) => ({ name, bytes: 4, changedAt: 1 })) });
  if (/^\/units\/\d+$/.test(call.path)) return answer({ id: UNIT, name: "Team", heads: [], members: [], left: [], concurrent: [], acting: [] });

  return answer({ code: "not-found", error: "none" }, 404);
});

const agency = standIn(
  "AGENCY",
  (call) => {
    const caller = Number(call.headers?.["owner-key"]);
    const supply = /^\/organisation-supply\/(\d+)$/.exec(call.path);

    if (supply !== null) {
      if (caller !== HEAD) return answer({ code: "forbidden", error: "not a head" }, 403);

      return Number(supply[1]) === UNIT ? answer({ unit: UNIT, open: true, items: UNIT_ITEMS }) : answer({ unit: EMPTY_UNIT, open: false, items: [] });
    }
    if (call.path === `/credentials?unit=${EMPTY_UNIT}`) return answer({ holder: "unit", items: [] });
    if (call.path.startsWith("/credentials?account=")) return answer({ holder: "person", items: PERSON_ROWS });
    if (call.path === "/personal-supply") {
      return answer({ items: [1, 2].map((id) => ({ id: String(id), road: "codex", secret: `codex-${id}`, place: id, enabled: true, refusedAt: null, addedAt: 0 })) });
    }
    if (call.path === "/fallback?owned=true") return answer({ accounts: [account("mine", { userId: HEAD }), account("own-api", { credentialKind: "api-key", keyFile: "/root/env/users/1/own-secret", userId: HEAD })] });
    if (call.path === "/fallback") {
      return answer({
        accounts: [
          account("shared", { credentialKind: "api-key", keyFile: "/root/env/anthropic-key", login: "gone" }),
          account("given", { unitId: UNIT }),
          account("drained", { credentialKind: "endpoint", balance: { amount: 0, currency: "USD", seenAt: 1 } }),
          account("someones", { userId: HEAD })
        ]
      });
    }
    if (call.path === "/providers") {
      return answer({
        items: [
          provider("openrouter", { quota: spentQuota(1000) }),
          provider("deepseek", { quota: quota({ has: false, balance: -0.04 }) }),
          provider("anthropic", { keyFile: "anthropic-api-key", quota: quota({ has: false }) })
        ]
      });
    }

    return answer({ code: "not-found", error: "none" }, 404);
  },
  { headers: true }
);

const globals: Record<string, unknown> = globalThis;
let reader = HEAD;

globalsRestoredAfter(["requireUserSession", "useRuntimeConfig"]);
globals.requireUserSession = async () => ({ sid: `supply-table-${reader}`, user: { id: reader, name: `member-${reader}` } });
globals.useRuntimeConfig = () => ({ app: { baseURL: "/" } });

const get = await routeOf<SupplyTable>(import("../../../apps/web/server/api/supply/[...path].get"));

function read(as: number, node: string | number) {
  reader = as;
  agency.asked.length = 0;

  return asked(get, { method: "GET", path: `/api/supply/credentials?node=${node}`, query: { node: String(node) }, context: {} } as RouteEvent);
}

const may = (rows: SupplyRow[]) => Object.fromEntries(rows.map((row) => [row.reference, [row.via, row.edits]]));
const callers = (path: string) => agency.asked.filter((call) => call.path.startsWith(path)).map((call) => [call.headers?.["owner-key"], call.headers?.["owner-role"]]);

describe("the table of logins and keys", () => {
  test("lets a head change their own rows and the unit's", async () => {
    const table = (await read(HEAD, "me")).answer!;

    expect(may(table.rows)).toEqual({
      mine: ["own", ["switch", "name", "remove", "sign-in"]],
      "key:1": ["own", ["switch", "secret", "remove", "order"]],
      "key:2": ["own", ["switch", "secret", "remove", "order"]],
      "key:5": ["unit", ["switch", "value", "remove"]]
    });
    expect(table.rows.map((row) => row.secret)).toEqual([null, "codex-1", "codex-2", "team-key"]);
    expect(table.adds).toEqual({ login: null, key: null });
    expect(callers("/personal-supply")).toEqual([[String(HEAD), "member"]]);
    expect(callers("/organisation-supply/")).toEqual([[String(HEAD), "member"]]);
  });

  test("offers no new value for a unit's key whose secret it cannot name", async () => {
    const item = UNIT_ITEMS[0]!;
    const named = item.secret;
    item.secret = "";
    try {
      expect(may((await read(HEAD, "me")).answer!.rows)["key:5"]).toEqual(["unit", ["switch", "remove"]]);
    } finally {
      item.secret = named;
    }
  });

  test("leaves a unit's rows unchangeable to a member, and their own to a reader whose account is read only", async () => {
    const member = (await read(MEMBER, "me")).answer!;

    expect(may(member.rows)["key:5"]).toEqual([null, []]);
    expect(member.rows.find((row) => row.reference === "key:5")?.secret).toBeNull();

    const looker = (await read(LOOKER, "me")).answer!;

    expect(looker.rows.map((row) => row.edits)).toEqual([[], [], [], []]);
    expect(looker.adds).toEqual({ login: "read-only", key: "read-only" });
  });

  test("reads an administrator's own node as theirs, asked naming them", async () => {
    await read(ADMIN, "me");

    expect(agency.asked.map((call) => call.path)).toContain(`/credentials?account=${ADMIN}`);
    expect(callers("/fallback")).toEqual([[String(ADMIN), "member"]]);
  });

  test("says why a unit holding nothing takes no key", async () => {
    expect((await read(HEAD, EMPTY_UNIT)).answer).toEqual({ rows: [], adds: { login: "unit-login", key: "organisation-closed" } });
  });

  test("answers the platform's rows to the administrator alone, naming secrets and carrying no value", async () => {
    expect((await read(HEAD, "platform")).status).toBe(404);
    expect(agency.asked).toEqual([]);

    const table = (await read(ADMIN, "platform")).answer!;

    expect(may(table.rows)).toEqual({
      shared: ["platform", ["switch", "name", "credential", "workspace", "unit", "remove"]],
      given: ["platform", ["switch", "name", "unit", "remove", "sign-in"]],
      drained: ["platform", ["switch", "name", "unit", "remove"]],
      "provider:openrouter": ["provider", ["value"]],
      "provider:deepseek": ["provider", ["value"]],
      "provider:anthropic": ["provider", ["value"]]
    });
    expect(table.rows.map((row) => [row.secret, row.state, row.openRequests])).toEqual([
      ["anthropic-key", "refused", null],
      [null, "open", null],
      [null, "spent", null],
      ["openrouter-key", "spent", "free-models"],
      ["deepseek-key", "spent", null],
      ["anthropic-api-key", "open", null]
    ]);
    expect(JSON.stringify(table)).not.toContain("never-shown");
    expect(JSON.stringify(table)).not.toContain("/root/env");
    expect(callers("/fallback")).toEqual([[String(ADMIN), "administrator"]]);
  });
});

describe("the credentials a road may name", () => {
  test("call each key by the secret the table shows, the reader's own and a headed unit's, and none to who is no head", async () => {
    const named = async (as: number) => {
      reader = as;
      const event = { method: "GET", path: "/api/credentials", context: { agencyOwner: { "owner-key": String(as), "owner-role": "member" } } } as RouteEvent;

      return Object.fromEntries((await nameCredentials(event as never, await readCredentials(event as never, null, as))).items.map((one) => [one.reference, one.secret]));
    };

    expect(await named(HEAD)).toEqual({ mine: undefined, "key:1": "codex-1", "key:2": "codex-2", "key:5": "team-key" });
    expect((await named(MEMBER))["key:5"]).toBeUndefined();
  });
});

describe("an Anthropic API key a road may name", () => {
  test("is called by its secret, the reader's own and a headed unit's, and a login keeps its own name", async () => {
    const rows = PERSON_ROWS.length;
    const items = UNIT_ITEMS.length;

    PERSON_ROWS.push(held("own-api", "person", { kind: "api-key" }), held("unit-api", "unit", { kind: "api-key" }));
    UNIT_ITEMS.push({ id: "account-unit-api", road: "claude-code", secret: "unit-secret", enabled: true, refusedAt: null });

    try {
      reader = HEAD;

      const event = { method: "GET", path: "/api/credentials", context: { agencyOwner: { "owner-key": String(HEAD), "owner-role": "member" } } } as RouteEvent;
      const read = await nameCredentials(event as never, await readCredentials(event as never, null, HEAD));
      const secrets = Object.fromEntries(read.items.map((one) => [one.reference, one.secret]));

      expect([secrets.mine, secrets["own-api"], secrets["unit-api"]]).toEqual([undefined, "own-secret", "unit-secret"]);
    } finally {
      PERSON_ROWS.length = rows;
      UNIT_ITEMS.length = items;
    }
  });
});
