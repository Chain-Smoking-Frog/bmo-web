import { signedInUser } from "./accounts";
import { agency, agencyCall, everySupervisor } from "./agency";
import { filedAccount, rowOwner, supervisorOwner } from "./agent-ownership";

import type { components } from "@agency/client/schema";
import type { H3Event } from "h3";

// Whose agents a signed-in user reads (docs/web.md, 「Access」): an agent's log, its run figures, its job lines and its own
// settings quote what was said in its rooms, a person's private room with their own BMO among them, so the
// administrator reads every agent that has an owner, and anyone else the agents their own account is filed as the
// owner of alone — their own BMO, and an agent of a role standing as theirs. Every other agent answers them as if it
// did not stand. The agency names the account each supervisor is filed under, and each role agent its account
// (its `docs/api.md`, 「Role agents」); a supervisor it files under no account, and a role agent under no account and
// no unit, is nobody's, and no act of it is taken up for anyone, the administrator included (docs/accounts.md, 「Whose BMO a
// supervisor is」). A supervisor is changed and removed by its owner and the administrator alone, by the same judge.
// A name the agency lists nowhere — a seat's run, an agent retired since — is left to the unit the route asks, which
// says whether it holds it.

type Schemas = components["schemas"];

// A role agent as the agency answers it, with the account it is filed under, which its published schema leaves out.
type HeldAgent = Schemas["RoleAgent"] & { ownerAccount?: string | null };

/** Refused as if the agent did not stand. */
function absent(): never {
  throw createError({ statusCode: 404, statusMessage: "Not Found" });
}

/** The agency's row of the supervisor of this name, none where it registers none. An agency that cannot be read is
 * refused as it is: the console will not act on a supervisor whose filing it cannot see. */
async function supervisorRow(name: string, supervisors: Promise<Schemas["Supervisor"][]>): Promise<Schemas["Supervisor"] | undefined> {
  return (await supervisors).find((one) => one.name === name);
}

/** The agency's row of the role agent of this name, none where it lists none. An agency that cannot be read is
 * refused as it is, as a supervisor's row is. */
async function roleAgentRow(name: string, madeFor: H3Event): Promise<HeldAgent | undefined> {
  const roles = (await agencyCall(agency(madeFor).GET("/roles"))).roles;

  return roles.flatMap((role) => (role.agents ?? []) as HeldAgent[]).find((agent) => agent.name === name);
}

/** A supervisor the signed-in user may change or remove: their own account's, and the administrator's of any
 * supervisor the agency files under an account; one it files under none, and one it registers none of,
 * answering as if it did not stand. */
export async function requireOwnSupervisor(event: H3Event, name: string): Promise<void> {
  const signed = await signedInUser(event);
  const listed = agencyCall(agency(event).GET("/supervisors")).then((page) => page.items);
  const row = await supervisorRow(name, listed);
  const owner = row === undefined ? null : supervisorOwner(row);

  if (owner === null) absent();
  if (signed.administrator) return;
  if (owner.id !== signed.id) absent();
}

/** An agent the signed-in user may read: their own account's, and the administrator's of any agent with an owner. A
 * supervisor or a role agent the agency files under no account and no unit answers every reader as if it did not
 * stand; a name the agency lists nowhere is the unit the route asks to say whether it stands. */
export async function requireReadableAgent(event: H3Event, name: string): Promise<void> {
  const signed = await signedInUser(event);
  const row = await supervisorRow(name, everySupervisor(event));

  if (row !== undefined && supervisorOwner(row) === null) absent();
  const agent = row === undefined ? await roleAgentRow(name, event) : undefined;
  if (agent !== undefined && rowOwner(agent) === null) absent();
  if (signed.administrator) return;

  const filed = row ?? agent;
  if (signed.id === null || filed === undefined || filedAccount(filed) !== signed.id) absent();
}
