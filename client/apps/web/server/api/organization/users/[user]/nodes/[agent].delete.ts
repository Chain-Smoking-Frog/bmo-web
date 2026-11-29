import { undesignateNode } from "../../../../../utils/account-service";
import { DESIGNATION_CODES, callerOf, organizationFailure } from "../../../../../utils/organization";
import { dropPersonNode, setDesignation } from "../../../../../utils/person-node";

// A person's designation onto a further machine taken away: agency's record of the account there first and the
// designation next, so a refusal from either leaves both as they stood; nothing is revoked at the hub (docs/web.md,
// 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();

  try {
    await dropPersonNode(user, agent);
    try {
      await undesignateNode(user, agent, callerOf(signed));
    } catch (refusal) {
      await setDesignation(user, agent).catch((error: unknown) => console.error(`account ${user}: its node ${agent} could not be set back: ${String(error)}`));
      throw refusal;
    }
  } catch (error) {
    throw organizationFailure(error, DESIGNATION_CODES);
  }

  setResponseStatus(event, 204);
});
