import { fail } from "./fail";

import { wording } from "#shared/wording";

import type { SignedIn } from "./accounts";

// The owner a unit acts for, as the console hands it on (docs/boundary.md, 「Calls the console makes」): the
// header `Owner-Key`, holding the signed-in login's user on the account service, its id written as a decimal
// number, and the header `Owner-Role`, `administrator` or `member`, what that login is on the platform as the
// account service's relation check answers it for that user (`admin` on `platform:root`). The key is what a unit
// judges by, asking the account service itself; the role stays for a unit that still reads it. The browser never
// chooses either: the console sets them on every call and socket it relays, in place of any the browser sent. A
// login with no user carries no key, and still its role.

export const OWNER_KEY_HEADER = "owner-key";
export const OWNER_ROLE_HEADER = "owner-role";

/** The role a signed-in login acts in: the relation check's answer for its user, as `signedInOf` holds it. */
export function ownerRoleOf(signed: SignedIn): "administrator" | "member" {
  return signed.administrator ? "administrator" : "member";
}

/** The owner headers a signed-in login's call is handed on with. */
export function ownerHeaders(signed: SignedIn): Record<string, string> {
  const key = ownerKeyOf(signed);

  return { ...(key === null ? {} : { [OWNER_KEY_HEADER]: key }), [OWNER_ROLE_HEADER]: ownerRoleOf(signed) };
}

/** The owner key of a signed-in login, or null where the login has no user. */
export function ownerKeyOf(signed: SignedIn): string | null {
  return signed.id === null ? null : String(signed.id);
}

/**
 * The owner key a call made for a signed-in login is handed on with. A login with no user is refused here: a call
 * naming no user is the console's own, which the account service answers on its token alone, so a call made for a
 * person never goes out as one.
 */
export function requireOwnerKey(signed: SignedIn): string {
  const key = ownerKeyOf(signed);

  if (key === null) throw fail(403, wording("organization.error.no_account"));

  return key;
}
