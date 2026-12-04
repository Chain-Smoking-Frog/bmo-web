import { resolveChain, shownName, userOf } from "./account-service";
import { agency, agencyCall } from "./agency";
import { recordNameOf, standRecordIdentity } from "./console-rooms";
import { readSupervisors } from "./axes";
import { ownTitles, standOwnBmo } from "./bmo-profile";
import { defaultAnswerer } from "./owner";
import { moveAdministratorKey } from "./owner-key";
import { standPersonNode } from "./person-node";
import { receiver, receiverCall } from "./receiver";

import type { components as ReceiverComponents } from "@bmo/receiver-client/schema";

/** The delegation chain's key of whether a person is given a supervisor as they sign up. */
const GIVEN_KIND = "agent-profile.given";

export { ownTitles, type OwnTitles } from "./bmo-profile";

/**
 * An account made ready, given its own BMO and its agents (docs/web.md, 「The join page」): a supervisor of the account
 * on the provider and model of the default answerer's road, titled by the person's name, its identity on the record
 * road named by the name it is shown by and linked to it (docs/accounts.md, 「Users and senders」), the agents its
 * declarations give it, and its machine as the node its runs stand on. The BMO and the agents are made once, the identity is the
 * same one every time, and the BMO's titles and the node are set every time; a part that cannot be made is written to
 * the log and the rest goes on. A caller that sets the node itself, saying agency's refusal of it, leaves it out.
 */
export async function standAccount(user: number, administrator: () => Promise<string | null> = moveAdministratorKey, options: { node?: boolean } = {}): Promise<void> {
  await standSupervisor(user).catch((error: unknown) => console.error(`account ${user}: its BMO could not be made: ${String(error)}`));
  await standNamedRecordIdentity(user, administrator).catch((error: unknown) => console.error(`account ${user}: its record identity could not be linked: ${String(error)}`));
  await standOwnBmo(user, { profile: true }).catch((error: unknown) => console.error(`account ${user}: its BMO could not take its name and profile: ${String(error)}`));
  await standAgents(user).catch((error: unknown) => console.error(`account ${user}: its agents could not be made: ${String(error)}`));
  if (options.node !== false) await standNode(user).catch((error: unknown) => console.error(`account ${user}: its node could not be set: ${String(error)}`));
}

// Whether a person is given a supervisor as they sign up: the delegation chain's word down their path, given where it
// cannot be read, so a person is never left without one for want of an answer.
async function givenSupervisor(user: number): Promise<boolean> {
  const resolved = await resolveChain(GIVEN_KIND, { person: String(user) }).catch(() => null);

  return resolved?.value !== false;
}

// The account's identity on the record road, stood with the name it is shown by and linked under `administrator`; a
// name the account service cannot say now leaves the name as it stands, since the identity is what the account speaks
// under.
async function standNamedRecordIdentity(user: number, administrator: () => Promise<string | null>): Promise<void> {
  const name = await recordNameOf(user).catch((error: unknown) => {
    console.warn(`account ${user}: its shown name could not be read for its record identity: ${String(error)}`);

    return null;
  });

  await standRecordIdentity(user, name, administrator);
}

// The machine the account is bound to, set in agency as the node its runs stand on (docs/accounts.md, 「Invitations and
// a person's machine」); only a machine the hub holds now is set, and one the node service has not listed yet is asked
// again on its own. Nobody reads a refusal on a screen, so agency's own code goes to the log.
async function standNode(user: number): Promise<void> {
  await standPersonNode(user);
}

export async function standSupervisor(user: number, options: { given?: boolean } = {}): Promise<void> {
  const supervisors = await readSupervisors();

  if (supervisors.some((supervisor) => supervisor.ownerAccount === user)) return;
  // A person whose organisation gives no supervisor at sign-up stands with none: its table of them stands empty
  // (docs/accounts.md, 「A person's BMO profile」). One the person adds back themselves is made all the same.
  if (options.given !== true && !(await givenSupervisor(user))) return;

  const answering = await defaultAnswerer();
  const template = supervisors.find((supervisor) => supervisor.name === answering) ?? supervisors[0];
  const road = template?.road ?? null;

  if (road === null) throw new Error("the agency holds no supervisor whose road a new one could take");

  const titles = ownTitles(nameOf(user, await userOf(user)));

  await receiverCall(
    receiver().POST("/supervisors", {
      body: {
        name: `u${user}`,
        label: titles.label,
        room: titles.room,
        provider: road.provider,
        model: road.model,
        repository: null,
        ownerAccount: user,
        sessionScope: "agent"
      } as ReceiverComponents["schemas"]["SupervisorRequest"]
    })
  );
}

/**
 * A person's own BMO and its private room made to follow the name people read them by and the profile standing for
 * them (docs/web.md, 「The join page」 and 「A person's BMO profile on the agency and the receiver」). Only a title the
 * console made itself is followed, so a title someone chose by hand stands; `before` is the person's name until now.
 */
export async function followPersonName(user: number, before = ""): Promise<void> {
  await standOwnBmo(user, { before });
}

// The name a person is read by: their person's name, else their login, else the account's own key where the
// service does not answer the user at all.
function nameOf(user: number, person: { name: string; fullName: string } | null): string {
  if (person === null) return `u${user}`;

  return shownName(person);
}

async function standAgents(user: number): Promise<void> {
  // The agency makes them off the declarations of the nearest link of the person's path declaring each role, the
  // platform's last — one agent of each that is on, carrying its road and settings (the agency's
  // `docs/role-agents.md`, 「The agents an account is given」).
  await agencyCall(agency().POST("/composed-agents/{ownerAccount}", { params: { path: { ownerAccount: user } } }));
}
