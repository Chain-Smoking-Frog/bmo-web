import { approveMachineShare, machineShares } from "./account-service";
import { listedNodes } from "./hardware";
import { PERSON_NODE_CODES, allRecords, nodeOfAgent, putRecord } from "./person-node";

import type { ProfileCaller } from "./account-service";
import type { HeldRecord } from "./person-node";
import type { ShareAnswer } from "@web/server-client";
import type { H3Event } from "h3";

// Agency's codes as a share's decider meets them: a holder's machine is set co-owned on its holder's own call alone.
const SHARE_CODES = { ...PERSON_NODE_CODES, forbidden: "invites.error.share_holder_only" };

/**
 * The holders' records of the machine a share names, the hub agent `machine`, as agency holds them: each holder's
 * record of the node the node service lists that agent under. A machine the node service does not list has none.
 */
async function holdersRecords(machine: string, holders: readonly string[]): Promise<HeldRecord[]> {
  const node = nodeOfAgent(await listedNodes(), machine);

  if (node === null) return [];

  return (await allRecords()).filter((one) => one.node === node.name && holders.includes(one.owner));
}

/**
 * A share bound at once at an invitation's ask, the asking browser's own machine, followed into agency as the
 * deployment's own (docs/accounts.md, 「A machine shared at an invitation's ask」): every holder's record of the
 * machine is set co-owned, so the asking account's record may name the machine beside theirs as its proof sets it.
 * A refusal is written to the log and the share stands.
 */
export async function followShare(answer: ShareAnswer): Promise<void> {
  if (answer.state !== "bound") return;

  const records = await holdersRecords(answer.machine, answer.holders).catch((error: unknown) => {
    console.error(`machine ${answer.machine}: its holders' records could not be read: ${String(error)}`);

    return [];
  });

  for (const record of records.filter((one) => !one.marks.coOwned)) {
    await putRecord(record.owner, record.node, { coOwned: true, own: false, default: record.marks.default }).catch((error: unknown) =>
      console.error(`account ${record.owner}: its node ${record.node} could not be set co-owned: ${String(error)}`)
    );
  }
}

/**
 * An ask to share a machine approved, agency judging first (docs/accounts.md, 「A machine shared at an invitation's
 * ask」): every holder's record of the machine is set co-owned in the decider's name, which agency accepts on the
 * holder's own call alone; only once it accepts every one is the share bound in the account service. A refusal, from
 * agency or from the account service, sets back each record already set, as the deployment's own, and is answered, so
 * the share stands nowhere. An ask the decider cannot read is left to the account service to refuse.
 */
export async function approveShare(user: string, caller: ProfileCaller, madeFor: H3Event): Promise<ShareAnswer> {
  const ask = (await machineShares(caller)).find((one) => one.user === user);

  if (ask === undefined) return await approveMachineShare(user, caller);

  const records = await holdersRecords(ask.machine, ask.holders.map((holder) => holder.user));
  const set: HeldRecord[] = [];

  try {
    for (const record of records.filter((one) => !one.marks.coOwned)) {
      await putRecord(record.owner, record.node, { coOwned: true, own: false, default: record.marks.default }, madeFor, SHARE_CODES);
      set.push(record);
    }

    return await approveMachineShare(user, caller);
  } catch (refusal) {
    for (const record of set) {
      await putRecord(record.owner, record.node, record.marks).catch((error: unknown) => console.error(`account ${record.owner}: its node ${record.node} could not be set back: ${String(error)}`));
    }
    throw refusal;
  }
}
