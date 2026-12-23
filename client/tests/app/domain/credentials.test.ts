import { describe, expect, test } from "bun:test";

import { credentialNumbers, credentialState } from "../../../apps/web/app/domain/credentials";

import type { CredentialView } from "../../../apps/web/shared/credentials";

function login(reference: string, name: string, owner: CredentialView["owner"], ownerAccount: number | null): CredentialView {
  return { reference, provider: "claude-code", kind: "directory", name, place: 1, state: "open", owner, ownerAccount, ownerUnit: null, ownerUnitName: null, closed: false };
}

describe("the numbers of a read's Claude logins", () => {
  test("count the logins no one owns in the read the deployment answers for itself", () => {
    const items = [login("acct-a", "claude-01", "none", null), login("acct-b", "claude-02", "none", null)];

    expect(credentialNumbers(items, "none").size).toBe(2);
  });

  test("leave the logins no one owns out of a person's read", () => {
    expect(credentialNumbers([login("acct-a", "claude-01", "none", null)], "person").size).toBe(0);
  });
});

describe("what a login waiting on time can do", () => {
  const t = (key: string) => key;

  test("says one never signed in, one resting, and one about to end by whether its end has passed", () => {
    expect(credentialState(t, { state: "never-signed-in" }).label).toBe("supply.label.login_none");
    expect(credentialState(t, { state: "resting" }).label).toBe("supply.label.usage_exhausted");
    expect(credentialState(t, { state: "ending", until: 7_300 }, 100).label).toBe("agents.label.login_expires");
    expect(credentialState(t, { state: "ending", until: 50 }, 100).label).toBe("supply.label.login_needed");
  });
});
