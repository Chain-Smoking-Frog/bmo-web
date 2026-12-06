import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { ACCOUNT_ID } from "../../support/ids";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// The agency remains the sole writer and validator, and its `/fallback` change takes the Claude account list's own
// actions alone (its docs/api.md, 「providers, models and model files」): these checks hold the web boundary to those,
// each arriving at the agency as it was asked, and refuse every road and route action before the agency is asked.

const agency = standIn("AGENCY", () => answer({ ok: true }));
const sent = agency.asked;

const handler = await routeOf<{ ok: true }>("../../apps/web/server/api/fallback.post");

async function post(body: unknown): Promise<{ status: number; message: string }> {
  const { status, message } = await asked(handler, { body });

  return { status, message };
}

// The Claude accounts. The bot owns every refusal; this route stops a malformed request from
// travelling and carries a path — never a credential.
test("carries the account list's own changes, and a path is all it takes of a credential", async () => {
  sent.length = 0;

  expect((await post({ action: "add-account", name: "Spare", kind: "directory", path: "/home/user/.claude-sub" })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "add-account", name: "Spare", kind: "directory", path: "/home/user/.claude-sub" });

  expect((await post({ action: "update-account", account: ACCOUNT_ID, name: "Main", kind: "token", path: "/home/user/sub.token" })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "update-account", account: ACCOUNT_ID, kind: "token" });

  expect((await post({ action: "set-account-enabled", account: ACCOUNT_ID, enabled: false })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "set-account-enabled", account: ACCOUNT_ID, enabled: false });

  expect((await post({ action: "add-account", name: "Key", kind: "api-key", path: "/home/user/.claude-key", keyFile: "anthropic-api-key", workspace: "" })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "add-account", kind: "api-key", keyFile: "anthropic-api-key", workspace: null });

  expect((await post({ action: "remove-account", account: ACCOUNT_ID })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "remove-account", account: ACCOUNT_ID });


  sent.length = 0;

  for (const body of [
    { action: "add-account", name: "", path: "/home/user/.claude-sub" },
    { action: "add-account", name: "Spare" },
    { action: "add-account", name: "Spare", path: "" },
    { action: "add-account", name: "Spare", kind: "keychain", path: "/home/user/.claude-sub" },
    { action: "update-account", name: "Spare" },
    { action: "remove-account" },
    { action: "set-account-enabled", account: ACCOUNT_ID },
    { action: "set-account-enabled", enabled: true },
    // The account order and the choice are gone: each road names its own account.
    { action: "set-account-order", order: [ACCOUNT_ID] },
    { action: "choose-account", account: ACCOUNT_ID },
    { action: "clear-account-choice" },
  ]) {
    expect(`${JSON.stringify(body)}: ${(await post(body)).status}`).toBe(`${JSON.stringify(body)}: 400`);
  }

  expect(sent).toEqual([]);
});

// Whether an account is lent and the unit a platform account is given to travel only on an edit that names them: one
// left out never reaches the agency, since a unit sent as none gives the account back to the platform.
test("carries the lending and the unit on an edit alone, and only where the edit names them", async () => {
  sent.length = 0;

  await post({ action: "set-account-enabled", account: ACCOUNT_ID, enabled: true });
  await post({ action: "update-account", account: ACCOUNT_ID, name: "Main", kind: "directory", path: "/home/user/.claude-sub" });

  for (const change of sent) {
    expect(change.body).not.toHaveProperty("unitId");
    expect(change.body).not.toHaveProperty("lendable");
  }

  sent.length = 0;

  expect((await post({ action: "update-account", account: ACCOUNT_ID, name: "Main", kind: "directory", path: "/home/user/.claude-sub", lendable: true, unitId: 7 })).status).toBe(200);
  expect(sent.at(-1)?.body).toMatchObject({ action: "update-account", account: ACCOUNT_ID, lendable: true, unitId: 7 });

  expect((await post({ action: "update-account", account: ACCOUNT_ID, name: "Main", kind: "directory", path: "/home/user/.claude-sub", unitId: null })).status).toBe(200);
  expect(sent.at(-1)?.body).toHaveProperty("unitId", null);
  expect(sent.at(-1)?.body).not.toHaveProperty("lendable");

  sent.length = 0;

  for (const body of [
    { action: "update-account", account: ACCOUNT_ID, lendable: "yes" },
    { action: "add-account", name: "Spare", kind: "directory", path: "/home/user/.claude-sub", lendable: true },
    { action: "update-account", account: ACCOUNT_ID, unitId: 0 },
    { action: "update-account", account: ACCOUNT_ID, unitId: 1.5 },
    { action: "update-account", account: ACCOUNT_ID, unitId: "7" },
    { action: "set-account-enabled", account: ACCOUNT_ID, enabled: true, unitId: 7 }
  ]) {
    expect(`${JSON.stringify(body)}: ${(await post(body)).status}`).toBe(`${JSON.stringify(body)}: 400`);
  }

  expect(sent).toEqual([]);
});

// The road and route actions the agency answers as gone or unknown: a work key's mode, its account and its models,
// the provider order and a provider's switch.
test("refuses every action that is not the account list's own, asking the agency nothing", async () => {
  sent.length = 0;

  for (const body of [
    { action: "set-route-mode", key: "agent-a", mode: "auto" },
    { action: "set-route-account", key: "agent-a", account: ACCOUNT_ID },
    { action: "set-claude", key: "agent-a", model: "model-a" },
    { action: "set-codex", key: "agent-a", codexModel: "model-a", codexEffort: "high" },
    { action: "set-openrouter", key: "agent-a", openrouterModel: "model-a" },
    { action: "set-provider-order", order: ["claude-code"] },
    { action: "set-provider-enabled", provider: "claude-code", enabled: false },
    { action: "set-gate-options", key: "gate-a", timeoutMs: 30_000 },
    {}
  ]) {
    expect(await post(body)).toMatchObject({ status: 400, message: wording("common.error.bad_action") });
  }

  expect(sent).toEqual([]);
});
