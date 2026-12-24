import { PERSON_NODE } from "./organization";
import { ORGANIZATION_PATH } from "#shared/paths";

import type { ClaudeAccountView } from "#shared/types";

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

// Whether the account is reached through a login of its own: an API key and an endpoint hold none, so no login of
// theirs is ever missing.
export function holdsLogin(account: ClaudeAccountView): boolean {
  return account.credentialKind === "directory" || account.credentialKind === "token";
}
