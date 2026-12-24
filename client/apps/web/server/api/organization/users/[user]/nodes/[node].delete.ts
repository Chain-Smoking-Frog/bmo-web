import { organizationFailure } from "../../../../../utils/organization";
import { undesignateJudged } from "../../../../../utils/person-node";

// A person's designation onto a further node taken away, nothing revoked at the hub: agency takes its record away in
// the name of the person signed in, judging who may as it judges a set (docs/web.md, 「System and organisation」, the
// units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<void> => {
  await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  try {
    await undesignateJudged(user, node, event);
  } catch (error) {
    throw organizationFailure(error);
  }

  setResponseStatus(event, 204);
});
