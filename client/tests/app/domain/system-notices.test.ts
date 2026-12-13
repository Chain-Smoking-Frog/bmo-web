import { describe, expect, test } from "bun:test";

import { systemNotices } from "../../../apps/web/app/domain/system-notices";

import type { ClaudeAccountView } from "../../../apps/web/shared/types";

function account(id: string, over: Partial<ClaudeAccountView> = {}): ClaudeAccountView {
  return {
    id,
    name: `claude-0${id}`,
    place: Number(id),
    enabled: true,
    credentialKind: "directory",
    credentialPath: "/home/user/.claude",
    login: "standing",
    loginCommand: `login-${id}`,
    onToken: false,
    nodeToken: null,
    nodeTokenCommand: `token-${id}`,
    nodeTokenEndsAt: 9_000,
    loginEndsAt: 5_000,
    roads: 0,
    restUntil: null,
    ...over
  };
}

describe("the system's notices", () => {
  test("come of a login near its end or ended, and of no other", () => {
    const notices = systemNotices([
      account("1"),
      account("2", { login: "ending", onToken: true }),
      account("3", { login: "gone", loginEndsAt: null }),
      account("4", { login: "none", loginEndsAt: null }),
      account("5", { login: "gone", credentialKind: "api-key" })
    ]);

    expect(notices.map((one) => [one.key, one.stands, one.command, one.tokenEndsAt])).toEqual([
      ["s:login:2:5000", "ending", "login-2", 9_000],
      ["s:login:3:gone", "gone", "login-3", null]
    ]);
    expect(notices.map((one) => one.accountNumber)).toEqual([2, 3]);
  });

  test("come of a node token with something to tell, beside the login's own", () => {
    const notices = systemNotices([
      account("1", { login: "gone", nodeToken: { stands: "ending", endsAt: 7_000 } }),
      account("2", { nodeToken: { stands: "missing", endsAt: null } })
    ]);

    expect(notices.map((one) => [one.key, one.login, one.command])).toEqual([
      ["s:login:1:5000", "here", "login-1"],
      ["s:node:1:ending:7000", "node-token", "token-1"],
      ["s:node:2:missing:none", "node-token", "token-2"]
    ]);
  });
});
