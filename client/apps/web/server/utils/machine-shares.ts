import { approveMachineShare, machineShares, userNode } from "./account-service";
import { followRecord, setCoOwned, setRecord } from "./person-node";

import type { ProfileCaller } from "./account-service";
import type { ShareAnswer, UserNode } from "@web/server-client";
import type { H3Event } from "h3";

/**
 * A share bound at once at an invitation's ask, the asking browser's own machine, followed into agency as the
 * deployment's own (docs/accounts.md, 「A machine shared at an invitation's ask」): every account already on the
 * machine has its record set as co-owned, so the asking account's record may name the machine beside theirs as its
 * proof sets it. A refusal is written to the log and the share stands.
 */
export async function followShare(answer: ShareAnswer): Promise<void> {
  if (answer.state !== "bound") return;

  for (const holder of answer.holders) {
    await followRecord(holder, answer.machine).catch((error: unknown) =>
      console.error(`account ${holder}: its node ${answer.machine} could not be set co-owned: ${String(error)}`)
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

  const set: { holder: string; before: UserNode }[] = [];

  try {
    for (const holder of ask.holders) {
      const before = await userNode(holder.user);

      await setCoOwned(holder.user, before, ask.machine, madeFor);
      set.push({ holder: holder.user, before });
    }

    return await approveMachineShare(user, caller);
  } catch (refusal) {
    for (const { holder, before } of set) {
      await setRecord(holder, before, ask.machine).catch((error: unknown) => console.error(`account ${holder}: its node ${ask.machine} could not be set back: ${String(error)}`));
    }
    throw refusal;
  }
}
