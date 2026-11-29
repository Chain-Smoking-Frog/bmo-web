import { DESIGNATION_CODES, callerOf, organizationFailure } from "../../../../../utils/organization";
import { undesignateJudged } from "../../../../../utils/person-node";

// A person's designation onto a further machine taken away, nothing revoked at the hub: agency takes its record away
// first, in the name of the person signed in, judging who may as it judges a set, and only then is the designation
// taken away in the account service, as the deployment's own; a refusal there puts agency's record back exactly as it
// stood. A designation agency holds no record of is the administrator's or the account's own to take away
// (docs/web.md, 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();

  try {
    await undesignateJudged(user, agent, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, DESIGNATION_CODES);
  }

  setResponseStatus(event, 204);
});
