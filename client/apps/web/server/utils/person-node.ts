import { designateNode, proveNode, rebindNode, revokeMachine, unbindNode, userNode } from "./account-service";
import { agency, agencyCall } from "./agency";

import type { ProfileCaller } from "./account-service";
import type { Rebound, UserNode } from "@web/server-client";

// Agency's records of the nodes an account's runs stand on (agency's `docs/person-nodes.md`, 「Which node is a
// person's」; docs/accounts.md, 「Invitations and a person's machine」): one a machine, the one the account is bound to
// set once the hub holds it, its own where it is not shared, and each designation beside it set shared; each taken
// away alone as the account leaves that machine.

// Agency's codes on its person-node routes, each with the pack's key for its sentence.
const PERSON_NODE_CODES = { "not-a-hub-node": "organization.error.not_a_hub_node", "node-taken": "organization.error.agency_node_taken" };

/**
 * The machine the account is bound to set as a node its runs stand on: agency's own machine of the account where the
 * administrator did not bind it shared, and a shared record of it where he did; a refusal carries agency's code in its
 * `data`.
 */
export async function setPersonNode(user: number | string, machine: string, shared = false): Promise<void> {
  await putRecord(user, shared ? { node: machine, shared } : { node: machine, own: true });
}

/** A machine the account is designated onto set as a further node it stands on, shared and not its own. */
export async function setDesignation(user: number | string, machine: string): Promise<void> {
  await putRecord(user, { node: machine, shared: true });
}

// One record set beside the account's others. The vendored agency client's body type names neither `own` nor
// `shared` as agency's `docs/api.md` states them (docs/boundary.md, 「Gaps the console meets」), so the body is built
// apart from the call.
async function putRecord(user: number | string, record: { node: string; shared?: boolean; own?: boolean }): Promise<void> {
  const body: { node: string } = record;

  await agencyCall(agency().PUT("/person-nodes/{ownerAccount}", { params: { path: { ownerAccount: String(user) } }, body }), {
    codes: PERSON_NODE_CODES
  });
}

/**
 * How a node set agency refused because the node service has not listed the machine yet is asked again: every
 * `everyMs` for `forMs` (docs/accounts.md, 「Invitations and a person's machine」). A test shortens them.
 */
export const nodeRetry = { everyMs: 5_000, forMs: 120_000 };

// The accounts whose node set is being asked again now, so one round runs for an account at a time.
const retrying = new Set<string>();

/** Whether the account's node set is being asked again now. */
export function nodeRetrying(user: number | string): boolean {
  return retrying.has(String(user));
}

/** The code a refusal from agency carries, or none. */
function codeOf(error: unknown): string | null {
  return (error as { data?: { code?: string | null } } | null)?.data?.code ?? null;
}

// One ask: the machine the account is bound to set as its node where the hub holds it. `none` where there is nothing
// to set, `not-listed` where the node service has not listed the machine yet; any other refusal is thrown with
// agency's code.
async function setOnce(user: string): Promise<"set" | "none" | "not-listed"> {
  const machine = await userNode(user);

  if (typeof machine.agent !== "string" || !machine.attached) return "none";

  try {
    await setPersonNode(user, machine.agent, machine.shared);

    return "set";
  } catch (error) {
    if (codeOf(error) === "not-a-hub-node") return "not-listed";

    throw new Error(`agency did not set ${machine.agent} (${codeOf(error) ?? "no code"})`, { cause: error });
  }
}

// The asks after the first, each reading the binding afresh, until one lands or the span ends.
async function askAgain(user: string): Promise<void> {
  const until = Date.now() + nodeRetry.forMs;

  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, nodeRetry.everyMs));

    try {
      const outcome = await setOnce(user);

      if (outcome === "set") console.info(`account ${user}: its node was set once the node service listed it`);
      if (outcome !== "not-listed") return;
    } catch (error) {
      console.error(`account ${user}: its node could not be set: ${String(error)}`);

      return;
    }
  }

  console.error(`account ${user}: the node service did not list its machine within ${nodeRetry.forMs / 1000} s; it is asked again at the account's next sign-in`);
}

/**
 * The machine the account is bound to set as the node its runs stand on, where the hub holds it. Where agency answers
 * that the node service has not listed the machine yet, the set is asked again on its own every few seconds for a
 * while, one round for an account at a time, and this resolves after the first ask; any other refusal is thrown.
 */
export async function standPersonNode(user: number | string): Promise<void> {
  const key = String(user);

  if (retrying.has(key)) return;
  if ((await setOnce(key)) !== "not-listed") return;

  console.warn(`account ${key}: the node service has not listed its machine yet; its node is asked again`);
  retrying.add(key);
  void askAgain(key).finally(() => retrying.delete(key));
}

/**
 * Whether one of agency's records of the account names `machine`: false while a set is being asked again or none
 * does, null where agency cannot be read or its list does not reach the account's records.
 */
export async function nodeSettled(user: number | string, machine: string): Promise<boolean | null> {
  if (nodeRetrying(user)) return false;

  try {
    const list = await agencyCall(agency().GET("/person-nodes"));

    if (list.items.some((one) => one.ownerAccount === String(user) && one.node === machine)) return true;

    return list.more ? null : false;
  } catch {
    return null;
  }
}

/**
 * Agency's record of the account on `machine` taken away, its records of other machines standing; a record agency
 * does not hold has nothing to take. The vendored agency client names no query on the route (docs/boundary.md,
 * 「Gaps the console meets」), so the query is handed over apart from its types.
 */
export async function dropPersonNode(user: number | string, machine: string): Promise<void> {
  const params = { path: { ownerAccount: String(user) }, query: { node: machine } } as { path: { ownerAccount: string } };

  try {
    await agencyCall(agency().DELETE("/person-nodes/{ownerAccount}", { params }));
  } catch (error) {
    if ((error as { data?: { code?: string | null } }).data?.code !== "not-found") throw error;
  }
}

/**
 * The machine an account was bound to before a rebinding taken from agency's records, unless a designation keeps the
 * account on it; a refusal goes to the log, since the binding has moved whatever agency answers.
 */
export async function leaveFormerMachine(user: string, before: UserNode, after: UserNode | Rebound): Promise<void> {
  const former = before.agent;

  if (typeof former !== "string" || former === after.agent) return;
  if ((await userNode(user)).designations.some((one) => one.agent === former)) return;

  await dropPersonNode(user, former).catch((error: unknown) => console.error(`account ${user}: its former node ${former} could not be taken away: ${String(error)}`));
}

/**
 * The account's machine proven where the hub holds it now, and then set as the node its runs stand on: a machine
 * the administrator bound the account to is set in agency once it attaches.
 */
export async function settleMachine(user: number | string): Promise<UserNode> {
  const machine = await proveNode(String(user));

  if (typeof machine.agent === "string" && machine.attached) await standPersonNode(user);

  return machine;
}

/**
 * A change to the account's binding that agency's record follows, held together across the two units: the account
 * service's word first, since it judges the account, its leaving, the machine's name and who else is bound there;
 * then agency's, asked by `follow`; and where agency refuses, the binding is put back as it stood before the change,
 * so a refused change leaves nothing behind in either unit. The refusal is answered as agency said it.
 */
export async function heldTogether<T>(user: string, caller: ProfileCaller, change: () => Promise<T>, follow: (changed: T, before: UserNode) => Promise<void>): Promise<T> {
  const before = await userNode(user);
  const changed = await change();

  try {
    await follow(changed, before);
  } catch (refusal) {
    await putBack(user, before, caller).catch((error: unknown) => console.error(`account ${user}: its binding could not be put back: ${String(error)}`));
    throw refusal;
  }

  return changed;
}

// The binding as it stood: the same machine with the same declaration, or none, and a designation the change turned
// into the binding made a designation again.
async function putBack(user: string, before: UserNode, caller: ProfileCaller): Promise<void> {
  if (typeof before.agent === "string") {
    await rebindNode(user, before.agent, before.shared, caller);
  } else {
    await unbindNode(user, caller);
  }

  const standing = new Set((await userNode(user)).designations.map((one) => one.agent));

  for (const designation of before.designations) {
    if (!standing.has(designation.agent)) await designateNode(user, designation.agent, caller);
  }
}

/**
 * The account's machine taken away, by the administrator or by the account itself (docs/accounts.md, 「Invitations
 * and a person's machine」). Agency's record goes first and the binding next, so a refusal from either leaves both
 * as they stood: a binding put back would be the administrator's to make, while agency's record is set back for any
 * account, as the proof sets it. Then, where the binding was not shared, its name is revoked at the hub through the
 * account service, so the machine is told to leave now or at its next hello and the desktop app asks to be connected
 * again; the binding is gone whatever the revoke meets, so a refused revoke goes to the log.
 */
export async function unlinkMachine(user: string, caller: ProfileCaller): Promise<void> {
  const machine = await userNode(user);
  const held = typeof machine.agent === "string" && machine.attached ? machine.agent : null;

  if (typeof machine.agent === "string") await dropPersonNode(user, machine.agent);
  try {
    await unbindNode(user, caller);
  } catch (refusal) {
    if (held !== null) {
      await setPersonNode(user, held, machine.shared).catch((error: unknown) => console.error(`account ${user}: its node could not be set back: ${String(error)}`));
    }
    throw refusal;
  }

  if (typeof machine.agent !== "string" || machine.shared) return;

  const agent = machine.agent;

  await revokeMachine(agent).catch((error: unknown) => console.error(`account ${user}: its machine ${agent} was not revoked: ${String(error)}`));
}
