import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { loginEndOf, systemPush } from "../../../apps/web/server/utils/system-push";

const end = { account: "4", name: "claude-02", login: "here" as const, stands: "ending" as const, leftMs: 24 * 3_600_000 };

describe("a login's end on agency's stream", () => {
  test("is read off either kind that tells one", () => {
    for (const kind of ["account.changed", "account-login-notice"]) {
      expect(loginEndOf({ kind, data: end })).toEqual(end);
    }
  });

  test("is none where the event tells no login's end", () => {
    expect(loginEndOf({ kind: "account.changed", data: { account: "4" } })).toBeNull();
    expect(loginEndOf({ kind: "events.missed", data: { after: 3, keptFrom: 9 } })).toBeNull();
    expect(loginEndOf({ kind: "session.changed", data: end })).toBeNull();
  });
});

describe("the notification of a login's end", () => {
  test("names the account as the screens count it, says how long is left and opens the accounts", () => {
    expect(systemPush("/console", end, 1)).toEqual({
      kind: "system",
      title: wording("push.title.system"),
      body: wording("side.status.login_ending", {
        name: wording("supply.label.login_numbered", { number: "01" }),
        time: wording("usage.label.until_days", { d: 1 })
      }),
      url: "/console/organization?company=platform&tab=supply-credentials#accounts",
      tag: "system:4:here"
    });
  });

  test("says a login has ended, and a node token missing", () => {
    const name = wording("supply.label.login_numbered", { number: "02" });

    expect(systemPush("/", { ...end, stands: "gone", leftMs: 0 }, null).body).toBe(wording("side.status.login_gone", { name }));
    expect(systemPush("/", { ...end, login: "node-token", stands: "missing", leftMs: null }, null).body).toBe(wording("side.status.token_missing", { name }));
  });
});
