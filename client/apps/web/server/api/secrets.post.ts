import { keepSecret } from "../utils/account-service";
import { requireSecretSpace, secretFailure, secretWriteOf } from "../utils/secrets";

import type { KeptSecret } from "#shared/types";

// A secret written under a name in the signed-in login's own space (docs/web.md, 「Settings」, the secret store section), as
// the body names it (`secretWriteOf`). The answer is what the server answered, the name, the size and the time; the value
// goes to the server and nowhere else.
export default defineEventHandler(async (event): Promise<KeptSecret> => {
  const user = requireSecretSpace(await signedInUser(event));
  const { name, written, replace } = await secretWriteOf(event);

  try {
    return await keepSecret(name, written, replace, user);
  } catch (error) {
    throw secretFailure(error, "secrets.error.save_failed");
  }
});
