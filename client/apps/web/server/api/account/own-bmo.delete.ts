import { standingBmoOf } from "../../utils/account-service";
import { receiver, receiverCall } from "../../utils/receiver";

import { wording } from "#shared/wording";

// The reader's own BMO taken away, `u<user>` (docs/web.md, the own agents section): only where their organisation
// lets them personalise their BMO. The receiver asks the agency for its half; its brain stays.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);

  if (signed.id === null) throw fail(403, wording("agents.error.supervisor_own_only"));

  const user = Number(signed.id);
  const standing = await standingBmoOf(user);

  if (!signed.administrator && !standing.personalize) throw fail(403, wording("bmo_profile.error.withheld"));

  await receiverCall(receiver().DELETE("/supervisors/{supervisorName}", { params: { path: { supervisorName: `u${user}` }, query: { by: signed.name } } }), {
    codes: SUPERVISOR_CODES
  });
  setResponseStatus(event, 204);
});
