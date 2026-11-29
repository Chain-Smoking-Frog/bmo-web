import { coOwnNode, designateNode, markDefaultNode, proveNode, rebindNode, revokeMachine, unbindNode, undesignateNode, unmarkDefaultNode, userNode } from "./account-service";
import { agency, agencyCall } from "./agency";
import { fail } from "./fail";

import { wording } from "#shared/wording";

import type { ProfileCaller } from "./account-service";
import type { Rebound, UserNode } from "@web/server-client";
import type { H3Event } from "h3";

// Agency's records of the nodes an account's runs stand on (agency's `docs/person-nodes.md`, 「Which node is a
// person's」; docs/accounts.md, 「Invitations and a person's machine」): one a machine, the one the account is bound to
// set once the hub holds it, its own where it is not co-owned, and each designation beside it set co-owned, the
// account's default node marked so; each taken away alone as the account leaves that machine. A set a person asks for
// on a screen is made in their name, handed the request it is made for, so agency judges who may; a set made as
// bookkeeping is the deployment's own.

// Agency's codes on its person-node routes, each with the pack's key for its sentence.
const PERSON_NODE_CODES = {
  "not-a-hub-node": "organization.error.not_a_hub_node",
  "node-taken": "organization.error.agency_node_taken",
  forbidden: "organization.error.node_forbidden",
  "not-in-unit": "organization.error.node_not_in_unit"
};

/** A record's marks, as agency's `docs/api.md` names them. */
interface RecordMarks {
  coOwned: boolean;
  own: boolean;
  default: boolean;
}

/**
 * The marks of the account's record on `machine` as the account service holds them: the machine it is bound to its
 * own where it is not co-owned, a designation co-owned and never its own, and either its default where so marked;
 * null where the account stands on no such machine.
 */
function marksOf(node: UserNode, machine: string): RecordMarks | null {
  if (node.agent === machine) return { coOwned: node.coOwned, own: !node.coOwned, default: node.default };

  const designation = node.designations.find((one) => one.agent === machine);

  return designation === undefined ? null : { coOwned: true, own: false, default: designation.default };
}

/**
 * The account's record on `machine` set in agency with its marks as `node`, the account's machines as the account
 * service answers them, holds them; in the name of the person signed in on `madeFor`, else as the deployment's own. A
 * machine the account does not stand on sets nothing; a refusal carries agency's code in its `data`.
 */
export async function setRecord(user: number | string, node: UserNode, machine: string, madeFor?: H3Event): Promise<void> {
  const marks = marksOf(node, machine);

  if (marks !== null) await putRecord(user, machine, marks, madeFor);
}

/** The account's record on `machine` set as the account service holds it now, read afresh. */
export async function followRecord(user: number | string, machine: string, madeFor?: H3Event): Promise<void> {
  await setRecord(user, await userNode(String(user)), machine, madeFor);
}

/** One of agency's records of an account: its node and its marks. */
interface HeldRecord {
  node: string;
  marks: RecordMarks;
}

/**
 * Agency's records of the account as they stand, read before a change so a set back restores them exactly. A mark
 * the vendored client types by its older name, `shared`, is read under either name (docs/boundary.md, 「Gaps the
 * console meets」).
 */
async function recordsOf(user: string): Promise<HeldRecord[]> {
  const list = await agencyCall(agency().GET("/person-nodes"));

  if (list.more) throw new Error(`agency's node records span more than one page, so account ${user}'s cannot be read whole`);

  return list.items
    .filter((one) => one.ownerAccount === user)
    .map((one) => {
      const row: Record<string, unknown> = { ...one };

      return { node: one.node, marks: { coOwned: row.coOwned === true || row.shared === true, own: row.own === true, default: row.default === true } };
    });
}

/** Agency's records of `machines` put back as `before` held them, as the deployment's own: set as they stood, or taken away where none stood. */
async function restoreRecords(user: string, before: readonly HeldRecord[], machines: readonly string[]): Promise<void> {
  for (const machine of new Set(machines)) {
    const held = before.find((one) => one.node === machine);

    await (held === undefined ? dropPersonNode(user, machine) : putRecord(user, machine, held.marks)).catch((error: unknown) =>
      console.error(`account ${user}: its node ${machine} could not be set back: ${String(error)}`)
    );
  }
}

/**
 * A change of the account's machines agency judges first (docs/accounts.md, 「Invitations and a person's machine」):
 * agency's records are read as they stand, `ask` makes the change in agency in the name of the person signed in, so
 * agency decides whether they may; only once agency accepts is the account service written, by `write`, as the
 * deployment's own; and where that write is refused, the records `touched` names are put back exactly as agency held
 * them, as the deployment's own, and the refusal answered.
 */
async function judgedFirst<T>(user: string, ask: () => Promise<void>, write: () => Promise<T>, touched: (before: readonly HeldRecord[]) => string[]): Promise<T> {
  const before = await recordsOf(user);

  await ask();

  try {
    return await write();
  } catch (refusal) {
    await restoreRecords(user, before, touched(before));
    throw refusal;
  }
}

/**
 * The account designated onto a further machine, co-owned, agency judging first in the name of the person signed in:
 * the machine it is bound to refused, one it is designated onto already answered as it stands.
 */
export async function designateJudged(user: string, agent: string, madeFor: H3Event): Promise<UserNode> {
  const before = await userNode(user);

  if (before.agent === agent) throw fail(409, wording("organization.error.designation_bound"));
  if (before.designations.some((one) => one.agent === agent)) return before;

  return await judgedFirst(
    user,
    () => putRecord(user, agent, { coOwned: true, own: false, default: false }, madeFor),
    () => designateNode(user, agent, null),
    () => [agent]
  );
}

/**
 * A designation taken away, agency judging first in the name of the person signed in: its record there is taken away,
 * and then the designation, as the deployment's own; a designation the account service refuses to take away puts
 * agency's record back exactly as it stood. Where agency holds no record of it there is nothing for agency to judge, so
 * the account service judges `caller`, the administrator or the account itself.
 */
export async function undesignateJudged(user: string, agent: string, caller: ProfileCaller, madeFor: H3Event): Promise<void> {
  const held = (await recordsOf(user)).some((one) => one.node === agent);

  if (!held) {
    await undesignateNode(user, agent, caller);

    return;
  }

  await judgedFirst(user, () => dropPersonNode(user, agent, madeFor), () => undesignateNode(user, agent, null), () => [agent]);
}

/**
 * The account's bound machine declared co-owned or no longer, agency judging first in the name of the person signed in
 * where it holds the machine's record; a machine the hub does not hold yet has no record for agency to judge, so the
 * account service judges `caller` there, the administrator alone.
 */
export async function coOwnJudged(user: string, coOwned: boolean, caller: ProfileCaller, madeFor: H3Event): Promise<UserNode> {
  const before = await userNode(user);
  const agent = before.agent;

  if (typeof agent !== "string" || !before.attached) return await coOwnNode(user, coOwned, caller);

  return await judgedFirst(
    user,
    () => putRecord(user, agent, { coOwned, own: !coOwned, default: before.default }, madeFor),
    () => coOwnNode(user, coOwned, null),
    () => [agent]
  );
}

/**
 * One of the account's machines marked its default node, agency judging first in the name of the person signed in
 * where it holds the machine's record: a designation always, the bound machine once the hub holds it. Elsewhere the
 * account service judges `caller`, the administrator alone, and answers a machine the account does not stand on.
 * Set back, the machine's record and the record agency marked the default before, whose mark the set cleared, stand
 * again exactly as agency held them.
 */
export async function markDefaultJudged(user: string, agent: string, caller: ProfileCaller, madeFor: H3Event): Promise<UserNode> {
  const before = await userNode(user);
  const marks = marksOf(before, agent);

  if (marks === null || (before.agent === agent && !before.attached)) return await markDefaultNode(user, agent, caller);

  return await judgedFirst(
    user,
    () => putRecord(user, agent, { ...marks, default: true }, madeFor),
    () => markDefaultNode(user, agent, null),
    (held) => [agent, ...held.filter((one) => one.marks.default).map((one) => one.node)]
  );
}

// One record set beside the account's others, its marks named whole, since a mark a set leaves out is cleared. The
// vendored agency client's body type names none of `own`, `coOwned` and `default` as agency's `docs/api.md` states
// them (docs/boundary.md, 「Gaps the console meets」), so the body is built apart from the call.
async function putRecord(user: number | string, machine: string, marks: RecordMarks, madeFor?: H3Event, codes: Readonly<Record<string, string>> = PERSON_NODE_CODES): Promise<void> {
  const body: { node: string } = {
    node: machine,
    ...(marks.coOwned ? { coOwned: true } : {}),
    ...(marks.own ? { own: true } : {}),
    ...(marks.default ? { default: true } : {})
  };

  await agencyCall(agency(madeFor).PUT("/person-nodes/{ownerAccount}", { params: { path: { ownerAccount: String(user) } }, body }), {
    codes
  });
}

// Agency's codes as a share's decider meets them: a holder's machine is set co-owned on its holder's own call alone.
const SHARE_CODES = { ...PERSON_NODE_CODES, forbidden: "invites.error.share_holder_only" };

/**
 * A holder's record of `machine` set co-owned, its default as `node` holds it, in the name of the share's decider
 * signed in on `madeFor`: agency lets the machine's holder alone make their own machine co-owned.
 */
export async function setCoOwned(user: string, node: UserNode, machine: string, madeFor: H3Event): Promise<void> {
  await putRecord(user, machine, { coOwned: true, own: false, default: marksOf(node, machine)?.default ?? false }, madeFor, SHARE_CODES);
}

/**
 * How a node set agency refused because the node service has not listed the machine yet is asked again: every
 * `everyMs` for `forMs` (docs/accounts.md, 「Invitations and a person's machine」), the time read off `now` and each
 * interval waited out by `wait`. A test shortens them, or stands its own clock in.
 */
export const nodeRetry = {
  everyMs: 5_000,
  forMs: 120_000,
  now: (): number => Date.now(),
  wait: async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))
};

// The rounds of the accounts whose node set is being asked again now, so one round runs for an account at a time.
const retrying = new Map<string, Promise<void>>();

/** Whether the account's node set is being asked again now. */
export function nodeRetrying(user: number | string): boolean {
  return retrying.has(String(user));
}

/** The round asking the account's node set again, settled once it ends; none where no round runs. */
export function nodeRound(user: number | string): Promise<void> | undefined {
  return retrying.get(String(user));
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
    await setRecord(user, machine, machine.agent);

    return "set";
  } catch (error) {
    if (codeOf(error) === "not-a-hub-node") return "not-listed";

    throw new Error(`agency did not set ${machine.agent} (${codeOf(error) ?? "no code"})`, { cause: error });
  }
}

// The asks after the first, each reading the binding afresh, until one lands or the span ends.
async function askAgain(user: string): Promise<void> {
  const until = nodeRetry.now() + nodeRetry.forMs;

  while (nodeRetry.now() < until) {
    await nodeRetry.wait(nodeRetry.everyMs);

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
  retrying.set(
    key,
    askAgain(key).finally(() => retrying.delete(key))
  );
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
 * Agency's record of the account on `machine` taken away, its records of other machines standing; in the name of the
 * person signed in on `madeFor`, whom agency judges as it judges a set, else as the deployment's own. A record agency
 * does not hold has nothing to take. The vendored agency client names no query on the route (docs/boundary.md,
 * 「Gaps the console meets」), so the query is handed over apart from its types.
 */
export async function dropPersonNode(user: number | string, machine: string, madeFor?: H3Event): Promise<void> {
  const params = { path: { ownerAccount: String(user) }, query: { node: machine } } as { path: { ownerAccount: string } };

  try {
    await agencyCall(agency(madeFor).DELETE("/person-nodes/{ownerAccount}", { params }), { codes: PERSON_NODE_CODES });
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

// The binding as it stood: the same machine with the same declaration, or none, a designation the change turned
// into the binding made a designation again, and the default node marked as it was, or none.
async function putBack(user: string, before: UserNode, caller: ProfileCaller): Promise<void> {
  if (typeof before.agent === "string") {
    await rebindNode(user, before.agent, before.coOwned, caller);
  } else {
    await unbindNode(user, caller);
  }

  const standing = new Set((await userNode(user)).designations.map((one) => one.agent));

  for (const designation of before.designations) {
    if (!standing.has(designation.agent)) await designateNode(user, designation.agent, caller);
  }

  const wasDefault = defaultOf(before);
  const isDefault = defaultOf(await userNode(user));

  if (wasDefault === isDefault) return;
  if (wasDefault !== null) {
    await markDefaultNode(user, wasDefault, caller);
  } else if (isDefault !== null) {
    await unmarkDefaultNode(user, isDefault, caller);
  }
}

/** The machine the account marks its default node, or null where it marks none. */
export function defaultOf(node: UserNode): string | null {
  if (typeof node.agent === "string" && node.default) return node.agent;

  return node.designations.find((one) => one.default)?.agent ?? null;
}

/**
 * The account's machine taken away, by the administrator or by the account itself (docs/accounts.md, 「Invitations
 * and a person's machine」). Agency's record goes first and the binding next, so a refusal from either leaves both
 * as they stood: a binding put back would be the administrator's to make, while agency's record is set back for any
 * account, as the proof sets it, as the deployment's own. Then, where the binding was not co-owned, its name is revoked at the hub through the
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
      await setRecord(user, machine, held).catch((error: unknown) => console.error(`account ${user}: its node could not be set back: ${String(error)}`));
    }
    throw refusal;
  }

  if (typeof machine.agent !== "string" || machine.coOwned) return;

  const agent = machine.agent;

  await revokeMachine(agent).catch((error: unknown) => console.error(`account ${user}: its machine ${agent} was not revoked: ${String(error)}`));
}
