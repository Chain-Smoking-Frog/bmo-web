import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { ACCOUNT_ID } from "../../support/ids";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// A person's own Claude accounts through the supply relay (docs/web.md, 「System and organisation」, the supply tab at the
// reader's own node): a switch, an edit of a name, a secret or a workspace and a removal each reach the agency naming the account, and an Anthropic API key of
// theirs is added as an `api-key` account handed the plain name of one of their own secrets and nothing else, whatever
// else the page sent. A secret named by a path or an address of another space, or none, is refused before the agency
// is asked.

const MEMBER = 9;

standIn("WEB_SERVER", (one) =>
  /^\/users\/[^/]+\/sections/.test(one.path) ? answer({ sections: [{ section: "account", read: true, write: true }] }) : answer({ code: "not-found", error: "none" }, 404)
);

const agency = standIn("AGENCY", (one) => (one.method === "PATCH" && (one.path === "/fallback" || one.path === "/personal-supply/3") ? answer({ ok: true }) : answer({ code: "not-found", error: "none" }, 404)), {
  headers: true
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "useRuntimeConfig"]);
globals.requireUserSession = async () => ({ sid: "session-a", user: { id: MEMBER, name: "member-a" }, administrator: false });
globals.useRuntimeConfig = () => ({ app: { baseURL: "/" } });

const post = await routeOf<unknown>(import("../../../apps/web/server/api/supply/[...path].post"));
const patch = await routeOf<unknown>(import("../../../apps/web/server/api/supply/[...path].patch"));

const call = (body: unknown) => asked(post, { method: "POST", path: "/api/supply/logins", body } as RouteEvent);
const changes = () => agency.asked.filter((one) => one.method === "PATCH" && one.path === "/fallback").map((one) => one.body);

describe("a person's own Claude accounts", () => {
  test("carries a switch and a removal naming the account", async () => {
    agency.asked.length = 0;

    expect((await call({ action: "set-account-enabled", account: ACCOUNT_ID, enabled: false })).status).toBe(200);
    expect((await call({ action: "remove-account", account: ACCOUNT_ID })).status).toBe(200);
    expect(changes()).toEqual([
      { action: "set-account-enabled", account: ACCOUNT_ID, enabled: false },
      { action: "remove-account", account: ACCOUNT_ID }
    ]);
  });

  test("carries a rename as the account and its new name alone", async () => {
    agency.asked.length = 0;

    const renamed = await call({ action: "update-account", account: ACCOUNT_ID, name: " work ", kind: "directory", path: "/home/user/.claude", unitId: 7 });

    expect(renamed.status).toBe(200);
    expect(changes()).toEqual([{ action: "update-account", account: ACCOUNT_ID, name: "work" }]);
  });

  test("carries a key account's secret and workspace as the body names them, an empty workspace let go", async () => {
    agency.asked.length = 0;

    await call({ action: "update-account", account: ACCOUNT_ID, keyFile: "other-key" });
    await call({ action: "update-account", account: ACCOUNT_ID, workspace: "" });

    expect(changes()).toEqual([
      { action: "update-account", account: ACCOUNT_ID, keyFile: "other-key" },
      { action: "update-account", account: ACCOUNT_ID, workspace: null }
    ]);
  });

  test("refuses an edit naming no account or nothing to change, asking the agency nothing", async () => {
    agency.asked.length = 0;

    expect(await call({ action: "update-account", name: "work" })).toMatchObject({ status: 400, message: wording("agents.error.pick_account") });
    expect(await call({ action: "update-account", account: ACCOUNT_ID, name: "  " })).toMatchObject({ status: 400, message: wording("supply.error.bad_request") });
    expect(await call({ action: "update-account", account: ACCOUNT_ID })).toMatchObject({ status: 400, message: wording("supply.error.bad_request") });
    expect(await call({ action: "update-account", account: ACCOUNT_ID, keyFile: "unit:7/key" })).toMatchObject({ status: 400, message: wording("supply.error.secret_name") });
    expect(changes()).toEqual([]);
  });

  test("carries a gateway key's new secret by its plain name alone", async () => {
    agency.asked.length = 0;

    const change = (secret: string) => asked(patch, { method: "PATCH", path: "/api/supply/personal/3", body: { secret } } as RouteEvent);

    expect((await change("new-key")).status).toBe(200);
    expect(await change("../other/key")).toMatchObject({ status: 400, message: wording("supply.error.secret_name") });
    expect(agency.asked.filter((one) => one.method === "PATCH").map((one) => one.body)).toEqual([{ secret: "new-key" }]);
  });

  test("adds an Anthropic API key as an api-key account by its secret's name alone", async () => {
    agency.asked.length = 0;

    const added = await call({ action: "add-account", keyFile: "anthropic-key", kind: "directory", path: "/home/user/.claude", name: "claude-01", workspace: "wrkspc_a" });

    expect(added.status).toBe(200);
    expect(changes()).toEqual([{ action: "add-account", kind: "api-key", keyFile: "anthropic-key" }]);
    // The account is the reader's: the agency is asked as that person, so it is theirs and the name is read in their
    // own secret space.
    const addedAs = agency.asked.find((one) => one.method === "PATCH");

    expect([addedAs?.headers?.["owner-key"], addedAs?.headers?.["owner-role"]]).toEqual([String(MEMBER), "member"]);
  });

  test("refuses a key named by no plain secret name, asking the agency nothing", async () => {
    agency.asked.length = 0;

    for (const keyFile of [undefined, "", "../other/key", "unit:7/key", "/etc/key", ".hidden"]) {
      expect(await call({ action: "add-account", keyFile })).toMatchObject({ status: 400, message: wording("supply.error.secret_name") });
    }

    expect(changes()).toEqual([]);
  });

  test("refuses the platform list's own actions", async () => {
    agency.asked.length = 0;

    for (const action of ["set-account-order"]) {
      expect(await call({ action, account: ACCOUNT_ID, unitId: 7 })).toMatchObject({ status: 400, message: wording("common.error.bad_action") });
    }

    expect(changes()).toEqual([]);
  });
});
