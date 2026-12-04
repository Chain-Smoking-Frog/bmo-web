import { userNode } from "../../../../../utils/account-service";
import { standAccount } from "../../../../../utils/account-standing";
import { MACHINE_CODES, organizationFailure } from "../../../../../utils/organization";
import { settleMachine } from "../../../../../utils/person-node";

import type { UserNode } from "@web/server-client";

// An account enabled with its machine proven made ready: its own BMO and its agents, the node being set by the proof's
// own step, where agency's refusal of it is said.
async function readied(user: string, machine: UserNode): Promise<void> {
  if (machine.attached && machine.active === true && /^\d+$/.test(user)) await standAccount(Number(user), undefined, { node: false });
}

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
    // The proof may have enabled the account before agency refused its node, as it does a machine the node service
    // has not listed yet: the account is made ready all the same, and the refusal said.
    const read = await userNode(user).catch(() => null);

    if (read !== null) await readied(user, read);
    throw organizationFailure(error, MACHINE_CODES);
  }

  await readied(user, machine);

  return machine;
});
