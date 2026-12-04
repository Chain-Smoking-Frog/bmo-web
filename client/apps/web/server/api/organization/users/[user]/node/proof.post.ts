import { standAccount } from "../../../../../utils/account-standing";
import { MACHINE_CODES, organizationFailure } from "../../../../../utils/organization";
import { settleMachine } from "../../../../../utils/person-node";

import type { UserNode } from "@web/server-client";

// Whether the machine a person's account was bound to has attached; attached, it is recorded as proven and set as
// their node in agency, and an account that waited for its machine, enabled with it, is made ready as the join page's
// proof makes it: its own BMO, its agents and its node (docs/web.md, 「Organisation settings」, the machine dialog).
export default defineEventHandler(async (event): Promise<UserNode> => {
  await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");
  let machine: UserNode;

  try {
    machine = await settleMachine(user);
  } catch (error) {
    throw organizationFailure(error, MACHINE_CODES);
  }

  // The node is set above, where agency's refusal of it is said; the rest of the account is made ready here.
  if (machine.attached && machine.active === true && /^\d+$/.test(user)) await standAccount(Number(user), undefined, { node: false });

  return machine;
});
