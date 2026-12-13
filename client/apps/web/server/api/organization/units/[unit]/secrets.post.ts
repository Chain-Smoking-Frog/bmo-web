import { writeUnitSecret } from "../../../../utils/account-service";
import { callerOf, unitNumber } from "../../../../utils/organization";
import { secretFailure, secretWriteOf } from "../../../../utils/secrets";

import type { KeptSecret } from "#shared/types";

// A secret written under a name in an organisation unit's space (docs/web.md, 「System and organisation」, the secrets tab), as
// the reader's own secrets are written (`secretWriteOf`): the answer is the name, the size and the time.
export default defineEventHandler(async (event): Promise<KeptSecret> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const signed = await signedInUser(event);
  const { name, written, replace } = await secretWriteOf(event);

  try {
    return await writeUnitSecret(unit, name, written, replace, callerOf(signed));
  } catch (error) {
    throw secretFailure(error, "secrets.error.save_failed");
  }
});
