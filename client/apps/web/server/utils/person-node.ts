import { proveNode, rebindNode, revokeMachine, unbindNode, userNode } from "./account-service";
import { agency, agencyCall } from "./agency";
import { fail } from "./fail";
import { labelNode, listedNodes } from "./hardware";

import { wording } from "#shared/wording";

import type { ProfileCaller } from "./account-service";
import type { ListedNode } from "./hardware";
import type { NodeRecordView, PersonNodes } from "#shared/person-machine";
import type { Rebound, UserNode } from "@web/server-client";
import type { H3Event } from "h3";

// Which node an account stands on is agency's record alone (agency's `docs/person-nodes.md`, 「Which node is a
// person's」; docs/accounts.md, 「Invitations and a person's machine」). The account service keeps the binding only:
// the hub name the desktop app installs under, whether the hub holds it and its proof. The two meet at the node
// service's list, which names each node and the hub agent it stands under, so the bound machine's node is the listed
// node whose agent the binding names. A change a person asks for on a screen is made in agency in their name, handed
// the request it is made for, so agency judges who may; a set made as bookkeeping is made as `service:web`.

/** An account's machines as the screens read them: its binding beside agency's records. */
export type PersonMachine = UserNode & PersonNodes;

// Agency's codes on its person-node routes, each with the pack's key for its sentence.
export const PERSON_NODE_CODES: Readonly<Record<string, string>> = {
  "not-a-hub-node": "organization.error.not_a_hub_node",
  "node-taken": "organization.error.agency_node_taken",
  forbidden: "organization.error.node_forbidden",
  "not-in-unit": "organization.error.node_not_in_unit"
};

// Agency's codes as a declaration of co-owning meets them: a record co-owned taken back while another account's
// record names the node.
const CO_OWNING_CODES = { ...PERSON_NODE_CODES, "node-taken": "organization.error.co_owned_in_use" };

// Agency's codes as a designation meets them: a node another account holds alone.
const DESIGNATION_CODES = { ...PERSON_NODE_CODES, "node-taken": "organization.error.designation_taken" };

/** A record's marks, as agency's `docs/api.md` names them. */
export interface RecordMarks {
  coOwned: boolean;
  own: boolean;
  default: boolean;
}

/** One of agency's records: whose, its node and its marks. */
export interface HeldRecord {
  owner: string;
  node: string;
  marks: RecordMarks;
}

/**
 * Every one of agency's records. A mark the vendored client types by its older name, `shared`, is read under either
 * name (docs/boundary.md, 「Gaps the console meets」).
 */
export async function allRecords(): Promise<HeldRecord[]> {
  const list = await agencyCall(agency().GET("/person-nodes"));

  if (list.more) throw new Error("agency's node records span more than one page, so they cannot be read whole");

  return list.items.map((one) => {
    const row: Record<string, unknown> = { ...one };

    return {
      owner: one.ownerAccount,
      node: one.node,
      marks: { coOwned: row.coOwned === true || row.shared === true, own: row.own === true, default: row.default === true }
    };
  });
}

/** Agency's records of one account. */
async function recordsOf(user: string): Promise<HeldRecord[]> {
  return (await allRecords()).filter((one) => one.owner === user);
}

/**
 * The listed node a hub agent stands under: the one the node service names that agent for, else one named the same
 * as the agent; none while the node service lists neither.
 */
export function nodeOfAgent(nodes: readonly ListedNode[], agent: string): ListedNode | null {
  return nodes.find((one) => one.agentName === agent) ?? nodes.find((one) => one.name === agent) ?? null;
}

/** Whether a listed node is the account's own PC: personal to it in the node service, not one of the shared nodes. */
function mineOf(node: ListedNode | null | undefined, user: string): boolean {
  return node?.ownership === "personal" && node.account === user;
}

/** The listed node the account's binding stands under, or none where it is bound to none or the list names none. */
function boundNode(nodes: readonly ListedNode[], machine: UserNode): ListedNode | null {
  return typeof machine.agent === "string" ? nodeOfAgent(nodes, machine.agent) : null;
}

/**
 * The account's machines as the screens read them: its binding as the account service answers it, its bound node
 * as the node service lists it, and agency's records, the bound node's marks read off its own record.
 */
export async function personMachine(user: string, machine?: UserNode): Promise<PersonMachine> {
  const binding = machine ?? (await userNode(user));
  const [nodes, records] = await Promise.all([listedNodes(), recordsOf(user)]);
  const bound = boundNode(nodes, binding);
  const boundRecord = bound === null ? undefined : records.find((one) => one.node === bound.name);
  const designations: NodeRecordView[] = records
    .filter((one) => one !== boundRecord)
    .map((one) => {
      const listed = nodes.find((node) => node.name === one.node);

      return { node: one.node, label: listed?.label ?? null, attached: listed?.connected === true, mine: mineOf(listed, user), ...one.marks };
    });
  const settled = typeof binding.agent === "string" && binding.attached ? { nodeSettled: boundRecord !== undefined } : {};

  return {
    ...binding,
    node: bound?.name ?? null,
    label: bound?.label ?? null,
    mine: mineOf(bound, user),
    coOwned: boundRecord?.marks.coOwned ?? false,
    default: boundRecord?.marks.default ?? false,
    designations,
    ...settled
  };
}

// One record set beside the account's others, its marks named whole, since a mark a set leaves out is cleared. The
// vendored agency client's body type names none of `own`, `coOwned` and `default` as agency's `docs/api.md` states
// them (docs/boundary.md, 「Gaps the console meets」), so the body is built apart from the call.
export async function putRecord(
  user: number | string,
  node: string,
  marks: RecordMarks,
  madeFor?: H3Event,
  codes: Readonly<Record<string, string>> = PERSON_NODE_CODES
): Promise<void> {
  const body: { node: string } = {
    node,
    ...(marks.coOwned ? { coOwned: true } : {}),
    ...(marks.own ? { own: true } : {}),
    ...(marks.default ? { default: true } : {})
  };

  await agencyCall(agency(madeFor).PUT("/person-nodes/{ownerAccount}", { params: { path: { ownerAccount: String(user) } }, body }), {
    codes
  });
}

/**
 * Agency's record of the account on `node` taken away, its records of other nodes standing; in the name of the
 * person signed in on `madeFor`, whom agency judges as it judges a set, else as `service:web`. A record agency
 * does not hold has nothing to take. The vendored agency client names no query on the route (docs/boundary.md,
 * 「Gaps the console meets」), so the query is handed over apart from its types.
 */
export async function dropPersonNode(user: number | string, node: string, madeFor?: H3Event): Promise<void> {
  const params = { path: { ownerAccount: String(user) }, query: { node } } as { path: { ownerAccount: string } };

  try {
    await agencyCall(agency(madeFor).DELETE("/person-nodes/{ownerAccount}", { params }), { codes: PERSON_NODE_CODES });
  } catch (error) {
    if (codeOf(error) !== "not-found") throw error;
  }
}

/**
 * The marks a fresh record of `node` takes beside the account's `own` records and everyone's `all`: co-owned where
 * another account's record names the node already or `coOwned` asks it, the account's own machine where it is not
 * co-owned and the account holds no own machine yet, and its default where it marks none. A record agency already
 * holds is never overturned by this: whatever agency holds of the account stands.
 */
export function freshMarks(user: string, node: string, all: readonly HeldRecord[], coOwned = false): RecordMarks {
  const own = all.filter((one) => one.owner === user);
  const shared = coOwned || all.some((one) => one.owner !== user && one.node === node);

  return {
    coOwned: shared,
    own: !shared && !own.some((one) => one.marks.own),
    default: !own.some((one) => one.marks.default)
  };
}

/** The account's bound machine with its node and record, refused where agency holds no record of it yet. */
async function settledBinding(user: string): Promise<{ node: string; record: HeldRecord }> {
  const machine = await userNode(user);
  const bound = typeof machine.agent === "string" && machine.attached ? boundNode(await listedNodes(), machine) : null;
  const record = bound === null ? undefined : (await recordsOf(user)).find((one) => one.node === bound.name);

  if (bound === null || record === undefined) throw fail(409, wording("organization.error.machine_not_settled"));

  return { node: bound.name, record };
}

/**
 * The account's bound machine declared co-owned or no longer, made in agency in the name of the person signed in;
 * a machine agency holds no record of yet is refused, since its record, once set, takes co-owning from whether
 * another account stands on it.
 */
export async function coOwnJudged(user: string, coOwned: boolean, madeFor: H3Event): Promise<PersonMachine> {
  const { node, record } = await settledBinding(user);

  await putRecord(user, node, { coOwned, own: !coOwned, default: record.marks.default }, madeFor, CO_OWNING_CODES);

  return await personMachine(user);
}

/** One of the account's nodes marked its default, agency clearing the mark on its others, in the name of the person signed in. */
export async function markDefaultJudged(user: string, node: string, madeFor: H3Event): Promise<PersonMachine> {
  const record = (await recordsOf(user)).find((one) => one.node === node);

  if (record === undefined) throw fail(404, wording("organization.error.node_record_none"));

  await putRecord(user, node, { ...record.marks, default: true }, madeFor);

  return await personMachine(user);
}

/**
 * The account designated onto a further node, co-owned, in the name of the person signed in: the node its binding
 * stands under refused, one it stands on already answered as it stands.
 */
export async function designateJudged(user: string, node: string, madeFor: H3Event): Promise<PersonMachine> {
  const before = await personMachine(user);

  if (before.node === node) throw fail(409, wording("organization.error.designation_bound"));
  if (before.designations.some((one) => one.node === node)) return before;

  await putRecord(user, node, { coOwned: true, own: false, default: false }, madeFor, DESIGNATION_CODES);

  return await personMachine(user);
}

/**
 * A designation taken away in the name of the person signed in, agency judging who may; the bound machine's record
 * goes with the binding alone, and a node the account has no record of is refused.
 */
export async function undesignateJudged(user: string, node: string, madeFor: H3Event): Promise<void> {
  const before = await personMachine(user);

  if (before.node === node) throw fail(409, wording("organization.error.designation_is_binding"));
  if (!before.designations.some((one) => one.node === node)) throw fail(404, wording("organization.error.node_record_none"));

  await dropPersonNode(user, node, madeFor);
}

/**
 * One of the account's own PCs shown by another name: the bound machine's node or a designation the node service
 * holds as personal to the account. Another node, a shared one or another account's, is refused, and a name another
 * node reads alike with is refused as taken.
 */
export async function renameNodeJudged(user: string, node: string, label: string): Promise<PersonMachine> {
  const before = await personMachine(user);
  const held = before.node === node ? { mine: before.mine } : before.designations.find((one) => one.node === node);

  if (held === undefined) throw fail(404, wording("organization.error.node_record_none"));
  if (!held.mine) throw fail(403, wording("machines.error.node_not_yours"));

  try {
    await labelNode(node, label);
  } catch (error) {
    if (codeOf(error) === "label-taken") throw fail(409, wording("machines.error.node_name_taken"));

    throw error;
  }

  return await personMachine(user);
}

/**
 * One of the account's nodes other than the bound machine taken off its list, in the name of the person signed in.
 * Agency's record goes; where the node is the account's own PC and no other account stands on it, the machine's hub
 * agent is revoked too, so the machine is told to leave, as it is when the bound machine is taken away. A refused
 * revoke goes to the log, since the record is gone. Where the record was the account's default, another of its
 * records takes the mark, the bound machine's first, so an account with nodes keeps one.
 */
export async function disconnectNodeJudged(user: string, node: string, madeFor: H3Event): Promise<PersonMachine> {
  const before = await personMachine(user);

  if (before.node === node) throw fail(409, wording("organization.error.designation_is_binding"));

  const held = before.designations.find((one) => one.node === node);

  if (held === undefined) throw fail(404, wording("organization.error.node_record_none"));

  const agent = held.mine && !held.coOwned ? (await listedNodes()).find((one) => one.name === node)?.agentName : null;

  await dropPersonNode(user, node, madeFor);

  if (held.default) {
    const rest = await recordsOf(user);
    const next = rest.find((one) => one.node === before.node) ?? rest[0];

    if (next !== undefined) await putRecord(user, next.node, { ...next.marks, default: true }, madeFor);
  }

  if (typeof agent === "string") {
    await revokeMachine(agent).catch((error: unknown) => console.error(`account ${user}: its node ${node} was not revoked: ${String(error)}`));
  }

  return await personMachine(user);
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
export function codeOf(error: unknown): string | null {
  return (error as { data?: { code?: string | null } } | null)?.data?.code ?? null;
}

// One ask: the machine the account is bound to set as its node where the hub holds it and agency holds no record of
// it yet. `none` where there is nothing to set, `not-listed` where the node service has not listed the machine yet;
// any other refusal is thrown with agency's code.
async function setOnce(user: string): Promise<"set" | "none" | "not-listed"> {
  const machine = await userNode(user);

  if (typeof machine.agent !== "string" || !machine.attached) return "none";

  const bound = boundNode(await listedNodes(), machine);

  if (bound === null) return "not-listed";

  const all = await allRecords();

  if (all.some((one) => one.owner === user && one.node === bound.name)) return "none";

  try {
    await putRecord(user, bound.name, freshMarks(user, bound.name, all));

    return "set";
  } catch (error) {
    if (codeOf(error) === "not-a-hub-node") return "not-listed";

    throw new Error(`agency did not set ${bound.name} (${codeOf(error) ?? "no code"})`, { cause: error });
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
 * The machine the account is bound to set as a node its runs stand on, where the hub holds it and agency holds no
 * record of it yet, with the marks `freshMarks` gives. Where the node service has not listed the machine yet, the set
 * is asked again on its own every few seconds for a while, one round for an account at a time, and this resolves
 * after the first ask; any other refusal is thrown.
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
 * The account's machine proven where the hub holds it now, and then set as the node its runs stand on: a machine
 * the administrator bound the account to is set in agency once it attaches.
 */
export async function settleMachine(user: number | string): Promise<UserNode> {
  const machine = await proveNode(String(user));

  if (typeof machine.agent === "string" && machine.attached) await standPersonNode(user);

  return machine;
}

/**
 * A person's account bound to another machine by the administrator, the one named or a fresh name (docs/accounts.md,
 * 「Invitations and a person's machine」). The account service judges the binding first; where the hub and the node
 * service hold the machine already, its record is set in agency at once in the name of the administrator signed in,
 * co-owned where `coOwned` asks it or another account stands on it, and where agency refuses, the binding is put back
 * as it stood and the refusal answered. The record of the machine it was bound to before leaves agency with the
 * binding, as `service:web`; a refusal of that goes to the log, since the binding has moved.
 */
export async function rebindJudged(user: string, agent: string | null, coOwned: boolean, caller: ProfileCaller, madeFor: H3Event): Promise<Rebound> {
  const before = await userNode(user);
  const rebound = await rebindNode(user, agent, caller);
  const nodes = await listedNodes();
  const former = boundNode(nodes, before);
  const fresh = rebound.attached ? nodeOfAgent(nodes, rebound.agent) : null;

  if (fresh !== null && fresh.name !== former?.name) {
    try {
      const all = await allRecords();
      const formerDefault = all.some((one) => one.owner === user && one.node === former?.name && one.marks.default);
      const others = all.filter((one) => !(one.owner === user && one.node === former?.name));
      const marks = freshMarks(user, fresh.name, others, coOwned);

      if (!all.some((one) => one.owner === user && one.node === fresh.name)) {
        await putRecord(user, fresh.name, { ...marks, default: marks.default || formerDefault }, madeFor);
      }
    } catch (refusal) {
      await (typeof before.agent === "string" ? rebindNode(user, before.agent, caller) : unbindNode(user, caller)).catch((error: unknown) =>
        console.error(`account ${user}: its binding could not be put back: ${String(error)}`)
      );
      throw refusal;
    }
  }

  if (former !== null && former.name !== fresh?.name && before.agent !== rebound.agent) {
    await dropPersonNode(user, former.name).catch((error: unknown) => console.error(`account ${user}: its former node ${former.name} could not be taken away: ${String(error)}`));
  }

  return rebound;
}

/**
 * The account's machine taken away, by the administrator or by the account itself (docs/accounts.md, 「Invitations
 * and a person's machine」). Agency's record of the bound node goes first and the binding next, so a refusal from
 * either leaves both as they stood: agency's record is set back as it stood, as `service:web`. Then, where the
 * record was not co-owned, the machine's hub agent, as the node service names it, is revoked at the hub through the
 * account service, so the machine is told to leave now or at its next hello and the desktop app asks to be connected
 * again; the binding is gone whatever the revoke meets, so a refused revoke goes to the log.
 */
export async function unlinkMachine(user: string, caller: ProfileCaller): Promise<void> {
  const machine = await userNode(user);
  const bound = typeof machine.agent === "string" ? boundNode(await listedNodes().catch(() => []), machine) : null;
  const record = bound === null ? undefined : (await recordsOf(user)).find((one) => one.node === bound.name);

  if (record !== undefined) await dropPersonNode(user, record.node);
  try {
    await unbindNode(user, caller);
  } catch (refusal) {
    if (record !== undefined) {
      await putRecord(user, record.node, record.marks).catch((error: unknown) => console.error(`account ${user}: its node could not be set back: ${String(error)}`));
    }
    throw refusal;
  }

  if (typeof machine.agent !== "string" || record?.marks.coOwned === true) return;

  const agent = bound?.agentName ?? machine.agent;

  await revokeMachine(agent).catch((error: unknown) => console.error(`account ${user}: its machine ${agent} was not revoked: ${String(error)}`));
}
