import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { accountCellText, accountChoices, accountKindLabel } from "../../../apps/web/app/domain/accounts";

import type { ClaudeAccountView } from "../../../apps/web/shared/types";
import { ACCOUNT_ID } from "../../support/ids";
import KO from "../../fixtures/app/domain/accounts.test.ko.json";

// What the screen makes of an account: the choices a work key is offered. Nothing here has a credential to render, because none reaches the browser.

function account(over: Partial<ClaudeAccountView> = {}): ClaudeAccountView {
  return {
    id: ACCOUNT_ID,
    name: KO.line_18,
    place: 2,
    enabled: true,
    credentialKind: "directory",
    credentialPath: "/home/user/.claude-sub",
    login: "standing",
    loginCommand: null,
    onToken: false,
    nodeToken: null,
    nodeTokenCommand: null,
    nodeTokenEndsAt: null,
    loginEndsAt: 1_702_592_000,
    roads: 0,
    restUntil: null,
    ...over
  };
}

describe("the logins a work key is offered", () => {
  test(KO.line_93, () => {
    const items = accountChoices(wording, [account({ id: "default", name: KO.line_94 }), account()]);

    expect(items.map((one) => [one.value, one.label])).toEqual([
      ["auto", KO.line_97],
      ["default", KO.line_98],
      [ACCOUNT_ID, KO.line_99]
    ]);
    expect(items.every((one) => one.disabled !== true)).toBe(true);
  });

  test("one that is off stands disabled with that as its reason", () => {
    const items = accountChoices(wording, [account({ enabled: false })]);

    expect(items[1]).toMatchObject({ value: ACCOUNT_ID, disabled: true, description: wording("agents.label.account_off") });
  });

  // A login the agency numbered is offered under the number of the account that owns it, never the number counting
  // every other account's logins among them (docs/web.md, 「System and organisation」, the supply tab).
  test("one numbered by the agency is offered under its own account's number", () => {
    const items = accountChoices(wording, [account({ id: "late", name: "claude-07", userId: 7 }), account({ id: "first", name: "claude-03", userId: 7 })]);

    expect(items.slice(1).map((one) => [one.value, one.label])).toEqual([
      ["late", wording("supply.label.login_numbered", { number: "02" })],
      ["first", wording("supply.label.login_numbered", { number: "01" })]
    ]);
  });
});

describe("what a key's cell reads", () => {
  test(KO.line_112, () => {
    expect(accountCellText(wording, [account()], ACCOUNT_ID)).toBe(KO.line_113);
    expect(accountCellText(wording, [account()], null)).toBe(wording("common.label.auto"));
  });

  test("an account no longer registered reads as the id the row still holds", () => {
    expect(accountCellText(wording, [account()], "gone-account")).toBe("gone-account");
  });

  test("one numbered by the agency reads as its own account's number", () => {
    const own = [account({ id: "late", name: "claude-07", userId: 7 }), account({ id: "first", name: "claude-03", userId: 7 })];

    expect(accountCellText(wording, own, "first")).toBe(wording("supply.label.login_numbered", { number: "01" }));
    expect(accountCellText(wording, own, "late")).toBe(wording("supply.label.login_numbered", { number: "02" }));
  });
});

describe("how a credential is reached", () => {
  test("is said as what it is, never as a credential", () => {
    expect(accountKindLabel(wording, "directory")).toBe(wording("agents.label.account_kind_directory"));
    expect(accountKindLabel(wording, "token")).toBe(wording("agents.label.account_kind_token"));
  });
});
