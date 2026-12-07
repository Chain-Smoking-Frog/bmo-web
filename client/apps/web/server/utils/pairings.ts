import { AccountRefusal, AccountServiceDown } from "./account-service";
import { fail } from "./fail";

import { wording } from "#shared/wording";

// The desktop app's pairing as the console hands it on (docs/web.md, 「Access」 and 「The desktop app's window」;
// docs/accounts.md, 「Desktop pairing」): the account service's codes said in the pack's words.

// The account service's codes on the pairing routes (docs/boundary.md, 「Desktop pairing」), each with its sentence.
const PAIRING_CODES: Readonly<Record<string, string>> = {
  "pairing-closed": "pairing.error.closed",
  "too-many-pairings": "pairing.error.too_many",
  "not-found": "pairing.error.not_found",
  "no-hub": "pairing.error.no_hub",
  left: "pairing.error.left"
};

/** What a pairing call came to, said in the pack's words, with the service's status where it named a code. */
export function pairingFailure(error: unknown): Error {
  if (error instanceof AccountServiceDown) return fail(503, wording("pairing.error.unreachable"));

  if (error instanceof AccountRefusal) {
    const key = PAIRING_CODES[error.code];

    return fail(key === undefined ? 502 : error.status, wording(key ?? "pairing.error.failed"));
  }

  return fail(500, wording("pairing.error.failed"));
}
