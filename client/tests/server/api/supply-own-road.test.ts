import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// A source a member gains in the settings (docs/web.md, 「Settings」, the supply section): a Claude login signed in or a
// gateway key or an Anthropic API key added carries their own BMO onto its provider where the agency answers that its own road takes no send
// now, the provider's first model with no advisor, at medium effort where the model lists it; a BMO whose road answers, one on that provider
// already and the administrator's own stay where they stand, and a carry the agency refuses leaves the source added.

const MEMBER = 9;
const OWN = "u9";
const LOGIN = "sign-in-own-road";

// The member's own account section, which the relay judges a personal supply call by, and no section of agent
// management, as a new member holds none: the carry reaches their BMO as a row filed under their own account
// (docs/web.md, 「Access」).
standIn("WEB_SERVER", (one) =>
  /^\/users\/[^/]+\/sections/.test(one.path) ? answer({ sections: [{ section: "account", read: true, write: true }] }) : answer({ code: "not-found", error: "none" }, 404)
);

let held = "deepseek";
let answers = false;
let patchRefused = false;

const agency = standIn("AGENCY", (one) => {
  if (one.method === "POST" && one.path === `/claude-logins/${LOGIN}/code`) return answer({ ok: true, accounts: [] });
  if (one.method === "PATCH" && one.path === "/fallback") return answer({ ok: true });
  if (one.method === "POST" && one.path === "/personal-supply") return answer({ key: "key-a", road: one.body?.road, secret: one.body?.secret, place: 1, enabled: true }, 201);
  if (one.method === "GET" && one.path.split("?")[0] === "/supervisors") return answer({ items: [{ name: OWN, label: "agent-a", ownerAccount: MEMBER }], more: false });
  if (one.method === "GET" && one.path === `/supervisors/${OWN}`) {
    return answer({ name: OWN, ownerAccount: MEMBER, provider: held, model: held === "deepseek" ? "deepseek-flash" : "claude-opus-5-5" });
  }
  if (one.method === "GET" && one.path === `/supervisors/${OWN}/road`) return answer({ supervisor: OWN, provider: held, answers, reason: answers ? null : "no source is left" });
  if (one.method === "GET" && one.path === "/provider-models/claude-code") {
    return answer({ provider: "claude-code", models: [{ id: "claude-opus-5-5", efforts: ["low", "medium", "high"] }, { id: "claude-sonnet-5-5", efforts: ["low", "medium", "high"] }], staleReadAt: null });
  }
  if (one.method === "GET" && one.path === "/provider-models/deepseek") return answer({ provider: "deepseek", models: [{ id: "deepseek-flash" }], staleReadAt: null });
  if (one.method === "PATCH" && one.path === `/supervisors/${OWN}`) {
    return patchRefused ? answer({ code: "forbidden", error: "refused" }, 403) : answer({ name: OWN, provider: one.body?.provider, model: one.body?.model });
  }

  return answer({ code: "not-found", error: "none" }, 404);
});

const globals: Record<string, unknown> = globalThis;
let session: Record<string, unknown> = { sid: "session-a", user: { id: MEMBER, name: "member-a" }, administrator: false };

globalsRestoredAfter(["requireUserSession", "useRuntimeConfig"]);
globals.requireUserSession = async () => session;
globals.useRuntimeConfig = () => ({ app: { baseURL: "/" } });

const post = await routeOf<unknown>(import("../../../apps/web/server/api/supply/[...path].post"));

const call = (path: string, body: unknown) => asked(post, { method: "POST", path: `/api/supply/${path}`, body } as RouteEvent);
const patches = () => agency.asked.filter((one) => one.method === "PATCH" && one.path !== "/fallback").map((one) => [one.path, one.body]);

function standing(provider: string, answering: boolean): void {
  agency.asked.length = 0;
  held = provider;
  answers = answering;
  patchRefused = false;
  session = { sid: "session-a", user: { id: MEMBER, name: "member-a" }, administrator: false };
}

describe("a source a member gains in the settings", () => {
  test("carries their BMO onto Claude Code once a sign-in is done, where its own road takes no send now", async () => {
    standing("deepseek", false);

    expect((await call(`signin/${LOGIN}/code`, { code: "code-a" })).status).toBe(200);
    expect(patches()).toEqual([[`/supervisors/${OWN}`, { provider: "claude-code", model: "claude-opus-5-5", advisor: null, effort: "medium" }]]);
  });

  test("carries their BMO onto a gateway key's road once the key is added, naming no effort its model does not list", async () => {
    standing("claude-code", false);

    expect((await call("personal", { road: "deepseek", secret: "secret-a" })).answer).toMatchObject({ key: "key-a", road: "deepseek" });
    expect(patches()).toEqual([[`/supervisors/${OWN}`, { provider: "deepseek", model: "deepseek-flash", advisor: null }]]);
  });

  test("carries their BMO onto Claude Code once an Anthropic API key of theirs is added, where its own road takes no send now", async () => {
    standing("deepseek", false);

    expect((await call("logins", { action: "add-account", keyFile: "anthropic-key" })).status).toBe(200);
    expect(patches()).toEqual([[`/supervisors/${OWN}`, { provider: "claude-code", model: "claude-opus-5-5", advisor: null, effort: "medium" }]]);
  });

  test("leaves a BMO whose road answers, one on that provider already and the administrator's own", async () => {
    standing("deepseek", true);
    await call(`signin/${LOGIN}/code`, { code: "code-a" });

    standing("claude-code", false);
    await call(`signin/${LOGIN}/code`, { code: "code-a" });

    standing("deepseek", false);
    session = { sid: "session-b", user: { id: 1, name: "boss" }, administrator: true };
    await call(`signin/${LOGIN}/code`, { code: "code-a" });

    expect(patches()).toEqual([]);
  });

  test("keeps the sign-in done where the agency refuses the carry", async () => {
    standing("deepseek", false);
    patchRefused = true;

    const done = await call(`signin/${LOGIN}/code`, { code: "code-a" });

    expect(done.status).toBe(200);
    expect(patches().length).toBe(1);
  });
});
