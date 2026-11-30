import { standingBmoOf } from "../../utils/account-service";
import { standSupervisor } from "../../utils/account-standing";
import { standOwnBmo } from "../../utils/bmo-profile";

import { wording } from "#shared/wording";

// The reader's own BMO made again, `u<user>`, as their sign-up makes one (docs/web.md, the own agents section): only
// where their organisation lets them personalise their BMO, and where they hold none. Its profile is stood on it at
// once.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const signed = await signedInUser(event);

  if (signed.id === null) throw fail(403, wording("agents.error.supervisor_own_only"));

  const user = Number(signed.id);
  const standing = await standingBmoOf(user);

  if (!signed.administrator && !standing.personalize) throw fail(403, wording("bmo_profile.error.withheld"));

  await standSupervisor(user, { given: true });
  await standOwnBmo(user, { profile: true }).catch((error: unknown) => console.error(`account ${user}: its BMO could not take its profile: ${String(error)}`));

  return { ok: true };
});
