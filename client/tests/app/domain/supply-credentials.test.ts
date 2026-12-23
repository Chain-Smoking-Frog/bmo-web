import { describe, expect, test } from "bun:test";

import { NO_UNIT, addKeyRequest, openedForm, removeRequest, saveRequests, signInCode, signInRoute, signInStart, supplyName, supplyNumbers, switchRequest } from "../../../apps/web/app/domain/supply-credentials";

import type { SupplyForm } from "../../../apps/web/app/domain/supply-credentials";
import type { SupplyRow } from "../../../apps/web/shared/supply-credentials";

// The calls a row of the logins-and-keys table is changed by (docs/web.md, the supply sections): each `via` reaches
// its own route, and a save carries only what was changed.

const row = (more: Partial<SupplyRow>): SupplyRow => ({
  reference: "a1",
  kind: "login",
  provider: "claude-code",
  name: "work",
  secret: null,
  owner: "person",
  ownerAccount: 9,
  ownerUnit: null,
  ownerUnitName: null,
  place: 1,
  enabled: true,
  state: "open",
  until: null,
  openRequests: null,
  closed: false,
  roads: 0,
  credentialKind: "directory",
  credentialPath: null,
  workspace: null,
  via: "own",
  edits: [],
  ...more
});

const key = (id: number, more: Partial<SupplyRow> = {}): SupplyRow =>
  row({ reference: `key:${id}`, kind: "key", provider: "codex", name: null, secret: `codex-${id}`, place: id, credentialKind: null, ...more });

const saved = (of: SupplyRow, change: Partial<SupplyForm>, rows: SupplyRow[] = [of]) => {
  const opened = openedForm(of, of.name ?? "", rows);

  return saveRequests(of, opened, { ...opened, ...change }).map((one) => [one.method, one.url, one.body]);
};

describe("a row's calls", () => {
  test("switch and removal go to the route of the row's via", () => {
    const rows = [
      row({}),
      key(3),
      // A unit's row goes to the unit that owns it, whatever node the table stands at.
      key(5, { via: "unit", ownerUnit: 21 }),
      row({ reference: "a2", via: "unit", ownerUnit: 21 }),
      row({ reference: "a3", via: "platform" })
    ];

    expect(rows.map((one) => switchRequest(one, false))).toEqual([
      { url: "/api/supply/logins", method: "POST", body: { action: "set-account-enabled", account: "a1", enabled: false } },
      { url: "/api/supply/personal/3", method: "PATCH", body: { enabled: false } },
      { url: "/api/organization/units/21/supply/keys/key-5", method: "PATCH", body: { enabled: false } },
      { url: "/api/organization/units/21/supply/keys/account-a2", method: "PATCH", body: { enabled: false } },
      { url: "/api/fallback", method: "POST", body: { action: "set-account-enabled", account: "a3", enabled: false } }
    ]);
    expect(rows.map(removeRequest)).toEqual([
      { url: "/api/supply/logins", method: "POST", body: { action: "remove-account", account: "a1" } },
      { url: "/api/supply/personal/3", method: "DELETE" },
      { url: "/api/organization/units/21/supply/keys/key-5", method: "DELETE" },
      { url: "/api/organization/units/21/supply/keys/account-a2", method: "DELETE" },
      { url: "/api/fallback", method: "POST", body: { action: "remove-account", account: "a3" } }
    ]);
    expect(switchRequest(row({ via: "provider" }), false)).toBeNull();
  });

  test("an untouched save asks nothing, and a changed field travels alone", () => {
    expect(saved(row({}), {})).toEqual([]);
    expect(saved(row({}), { name: "home" })).toEqual([["POST", "/api/supply/logins", { action: "update-account", account: "a1", name: "home" }]]);
    expect(saved(row({ via: "platform" }), { name: "home" })).toEqual([["POST", "/api/fallback", { action: "update-account", account: "a1", name: "home" }]]);
    expect(saved(row({ kind: "key", credentialKind: "api-key", secret: "old" }), { secret: "new" })).toEqual([
      ["POST", "/api/supply/logins", { action: "update-account", account: "a1", keyFile: "new" }]
    ]);
    expect(saved(key(3), { secret: "other" })).toEqual([["PATCH", "/api/supply/personal/3", { secret: "other" }]]);
    expect(saved(row({ via: "unit", ownerUnit: 21 }), { name: "team" })).toEqual([["PATCH", "/api/organization/units/21/supply/keys/account-a1", { name: "team" }]]);
  });

  test("a unit's new value is written to its secret, then lifts the refusal of a key that is on", () => {
    const of = key(5, { via: "unit", ownerUnit: 21, secret: "team-key" });
    const written = ["POST", "/api/organization/units/21/secrets", { name: "team-key", value: "sk-new", replace: true }];

    expect(saved(of, { value: " sk-new " })).toEqual([written, ["PATCH", "/api/organization/units/21/supply/keys/key-5", { enabled: true }]]);
    expect(saved({ ...of, enabled: false }, { value: "sk-new" })).toEqual([written]);
    expect(saved(row({ via: "provider", kind: "key", secret: "openrouter-key" }), { value: "sk-new" })).toEqual([
      ["POST", "/api/secrets", { name: "openrouter-key", value: "sk-new", replace: true }]
    ]);
  });

  test("a platform account's secret and workspace travel beside the API key kind, the rest only where changed", () => {
    const of = row({ via: "platform", kind: "key", credentialKind: "api-key", secret: "anthropic", credentialPath: "/homes/a1" });
    const edit = (body: Record<string, unknown>) => [["POST", "/api/fallback", { action: "update-account", account: "a1", ...body }]];

    expect(saved(of, { workspace: "wrkspc_a" })).toEqual(edit({ workspace: "wrkspc_a", kind: "api-key" }));
    expect(saved(of, { path: "/homes/b" })).toEqual(edit({ path: "/homes/b" }));
    expect(saved(of, { unit: "21" })).toEqual(edit({ unitId: 21 }));
    expect(saved({ ...of, ownerUnit: 21 }, { unit: NO_UNIT })).toEqual(edit({ unitId: null }));
    expect(saved(of, { kind: "directory", workspace: "wrkspc_a" })).toEqual(edit({ kind: "directory" }));
    // A workspace given with the change into an API key follows it, since the agency takes it on an API key alone.
    expect(saved({ ...of, credentialKind: "directory", secret: null }, { kind: "api-key", keyFile: "anthropic", workspace: "wrkspc_a" })).toEqual([
      ...edit({ kind: "api-key", keyFile: "anthropic" }),
      ...edit({ kind: "api-key", workspace: "wrkspc_a" })
    ]);
  });

  test("a new order asks each key's place front to back, as the list moves under it", () => {
    const rows = [1, 2, 3, 4].map((id) => key(id));

    expect(saved(rows[0]!, { order: ["key:3", "key:2", "key:4", "key:1"] }, rows)).toEqual([
      ["PATCH", "/api/supply/personal/3", { place: 1 }],
      ["PATCH", "/api/supply/personal/2", { place: 2 }],
      ["PATCH", "/api/supply/personal/4", { place: 3 }]
    ]);
  });
});

describe("an added key", () => {
  test("goes to the route of the node it is added at", () => {
    const ask = { road: "claude", secret: "my-key", name: " team-key ", value: "sk-new", keyFile: "openrouter-key" };

    expect([addKeyRequest("me", ask), addKeyRequest("me", { ...ask, road: "codex" }), addKeyRequest(21, ask), addKeyRequest("platform", ask)]).toEqual([
      { url: "/api/supply/logins", method: "POST", body: { action: "add-account", keyFile: "my-key" } },
      { url: "/api/supply/personal", method: "POST", body: { road: "codex", secret: "my-key" } },
      { url: "/api/organization/units/21/supply/keys", method: "POST", body: { road: "claude-code", name: "team-key", value: "sk-new" } },
      { url: "/api/secrets", method: "POST", body: { name: "openrouter-key", value: "sk-new", replace: true } }
    ]);
  });
});

describe("a row's name", () => {
  test("calls a unit's login the same beside a person's logins as among the unit's own", () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}${JSON.stringify(values ?? {})}`;
    const unit = row({ reference: "u1", name: "claude-03", owner: "unit", ownerAccount: null, ownerUnit: 21 });
    const own = row({ reference: "a1", name: "claude-01" });
    const platform = row({ reference: "p1", name: "claude-02", owner: "none", ownerAccount: null });

    expect(supplyName(t, unit, supplyNumbers([own, platform, unit]))).toBe(supplyName(t, unit, supplyNumbers([unit])));
  });
});

describe("a sign-in's calls", () => {
  test("start on the route of the row's via, a new login naming nothing, and finish with the code pasted", () => {
    const own = row({});

    expect([signInStart(null), signInStart(own), signInStart(row({ reference: "a3", via: "platform" }))]).toEqual([
      { url: "/api/supply/signin", method: "POST", body: {} },
      { url: "/api/supply/signin", method: "POST", body: { account: "a1" } },
      { url: "/api/claude-logins", method: "POST", body: { account: "a3" } }
    ]);
    expect(signInCode(signInRoute(row({ via: "unit" })), "s 1", " abc#state ")).toEqual({ url: "/api/claude-logins/s%201/code", method: "POST", body: { code: "abc#state" } });
  });
});
