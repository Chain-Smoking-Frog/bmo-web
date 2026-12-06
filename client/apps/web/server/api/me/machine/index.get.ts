import { AccountServiceDown, userNode } from "../../../utils/account-service";
import { fail } from "../../../utils/fail";
import { personMachine, standPersonNode } from "../../../utils/person-node";

import { wording } from "#shared/wording";

import type { PersonMachine } from "../../../utils/person-node";
import type { UserNode } from "@web/server-client";

// The machine the reader's own account is connected to, for the settings' machine section (docs/web.md, 「Settings」,
// the machine section): read alone, so opening the section records no proof. A login with no user of the account
// service has none. Agency's records of the reader's nodes are read beside it; while the hub holds the machine,
// `nodeSettled` says whether a record names it, and a record that does not is asked for. Where agency or the node
// service cannot be read, the binding is answered alone.
export default defineEventHandler(async (event): Promise<UserNode | PersonMachine> => {
  const key = ownerKeyOf(await signedInUser(event));

  if (key === null) throw fail(404, wording("machines.error.no_account"));

  let machine: UserNode;

  try {
    machine = await userNode(key);
  } catch (error) {
    throw fail(error instanceof AccountServiceDown ? 503 : 502, wording(error instanceof AccountServiceDown ? "machines.error.unreachable" : "machines.error.failed"));
  }

  const read = await personMachine(key, machine).catch((error: unknown) => {
    console.error(`account ${key}: its nodes could not be read: ${String(error)}`);

    return null;
  });

  if (read === null) return machine;

  // A record that does not name the machine, with no ask running, is asked for now, as a sign-in would.
  if (read.nodeSettled === false) {
    void standPersonNode(key).catch((error: unknown) => console.error(`account ${key}: its node could not be set: ${String(error)}`));
  }

  return read;
});
