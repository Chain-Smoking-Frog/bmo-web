import { loginNumbers, loginText } from "#shared/claude-logins";
import { PERSON_NODE } from "./organization";
import { ORGANIZATION_PATH } from "#shared/paths";
import { AUTO_LABEL } from "./agent-settings";

import type { CellChoice } from "./agent-settings";
import type { ClaudeAccountView } from "#shared/types";
import type { Translate } from "#shared/wording";

// The Claude accounts as the screen reads them. What a row says of a credential is where it is
// reached and how its login stands; nothing here has a credential to show, because nothing the bot
// answers with carries one.

// A member's own logins: the supply page with their own node chosen (docs/web.md, 「System and organisation」).
export const OWN_ACCOUNTS_ADDRESS = `${ORGANIZATION_PATH}?company=${PERSON_NODE}&tab=supply-credentials`;

export const ACCOUNT_KINDS = [
  { value: "directory", label: "agents.label.account_kind_directory" },
  { value: "token", label: "agents.label.account_kind_token" },
  { value: "api-key", label: "agents.label.account_kind_api_key" }
] as const;

export function accountKindLabel(t: Translate, kind: ClaudeAccountView["credentialKind"]): string {
  const key = ACCOUNT_KINDS.find((one) => one.value === kind)?.label;

  return key === undefined ? kind : t(key);
}

// Whether the account is reached through a login of its own: an API key and an endpoint hold none, so no login of
// theirs is ever missing.
export function holdsLogin(account: ClaudeAccountView): boolean {
  return account.credentialKind === "directory" || account.credentialKind === "token";
}

// The logins a work key may be put on: the automatic choice, which walks the account order, then every account
// under the name its screen gives it — its number in the list, where the console counts one
// (docs/web.md, 「System and organisation」, the supply tab). One they turned off stands disabled with that as its reason.
export function accountChoices(t: Translate, accounts: readonly ClaudeAccountView[]): CellChoice[] {
  const numbers = loginNumbers(accounts);

  return [
    { value: "auto", label: t(AUTO_LABEL) },
    ...accounts.map((one) => ({
      value: one.id,
      label: loginText(t, one.name, numbers.get(one.id)),
      disabled: !one.enabled,
      ...(one.enabled ? {} : { description: t("agents.label.account_off") })
    }))
  ];
}

// What a key's account cell reads: the account it is pinned to under the name its screen gives it, the automatic
// choice where it walks the order, and nothing at all where the key's runs never reach an account.
export function accountCellText(t: Translate, accounts: readonly ClaudeAccountView[], account: string | null): string {
  if (account === null) {
    return t(AUTO_LABEL);
  }

  const pinned = accounts.find((one) => one.id === account);

  return pinned === undefined ? account : loginText(t, pinned.name, loginNumbers(accounts).get(pinned.id));
}
