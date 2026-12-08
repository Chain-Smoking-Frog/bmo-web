import { describe, expect, test } from "bun:test";

import "../../support/nitro";
import { callerOf } from "../../../apps/web/server/utils/organization";
import { requireOwnerKey } from "../../../apps/web/server/utils/owner-key";
import { profileCaller } from "../../../apps/web/server/utils/profile";
import { wording } from "../../../apps/web/shared/wording";

// A call made for a signed-in login is handed on with its user; a login naming no user is refused rather than handed
// on with an empty key, which the account service would read as the console's own call, answered on its token alone.

describe("the owner key of a call made for a login", () => {
  test("is the login's user, and a login with none is refused on every road that hands one on", () => {
    expect(requireOwnerKey({ name: "member-a", id: 7, administrator: false })).toBe("7");
    expect(callerOf({ name: "member-a", id: 7, administrator: false })).toEqual({ key: "7" });

    const nobody = { name: "console-a", id: null, administrator: false };

    for (const road of [() => requireOwnerKey(nobody), () => callerOf(nobody), () => profileCaller(nobody)]) {
      let refused: unknown = null;

      try {
        road();
      } catch (error) {
        refused = error;
      }

      expect(refused).toMatchObject({ statusCode: 403, message: wording("organization.error.no_account") });
    }
  });
});
