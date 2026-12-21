import { listedSupervisors } from "../utils/agent-ownership";

import type { SupervisorView } from "#shared/axes";

// Every supervisor in the agency's order whose account the reader is filed as the owner of (docs/web.md, 「Access」),
// each with its road, its warming and its compaction threshold (the agency's `docs/api.md`, 「supervisors」;
// docs/web.md, 「Agent management screen」). A supervisor the agency files under no account stands
// here for nobody, the reader's own screen included (docs/accounts.md, 「Whose BMO a supervisor is」).
export default defineEventHandler(async (event): Promise<SupervisorView[]> => {
  const signed = await signedInUser(event);
  // Where the address names a node of the tree, the agency answers what that reader reaches there and the
  // console's own whose-row rule stands aside; unscoped, the list holds the reader's own supervisors alone (the agency's
  // `docs/api.md`, 「Who a caller acts for」; docs/web.md, 「Access」).
  const scope = ownerParamsOf(getQuery(event));

  // The agency's supervisor list takes no `platform`.
  return scope === undefined || scope.platform ? listedSupervisors(await readSupervisors(event), signed.id) : await readSupervisors(event, scope);
});
