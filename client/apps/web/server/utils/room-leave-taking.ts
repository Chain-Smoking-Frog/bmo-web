import { takeOutOfRoom } from "./console-rooms";
import { leaveCarriedOut, leaveOwed, owedLeaves } from "./room-leaves";

import type { OwedLeave } from "./room-leaves";

// A leave carried to the receiver (docs/web.md, 「Access」): the console writes the leave down whatever the receiver
// answers, so a person always leaves; where the receiver or the messenger behind it fails, the membership it still
// holds is asked to be taken away again on every pass until it is, the leave hiding it meanwhile.

// The receiver's answer that the account holds no membership there, so nothing is left to take away.
const NOTHING_TO_TAKE = "not-found";

/** Whether a take-out that did not go through still leaves a membership for the receiver to take away. */
export function takeOutOwed(error: unknown): boolean {
  return (error as { data?: { code?: unknown } } | null)?.data?.code !== NOTHING_TO_TAKE;
}

/** The account's leaving of the room asked of the receiver, as the account itself; whether it is still owed. */
export async function leaveOnReceiver(leave: OwedLeave): Promise<boolean> {
  try {
    await takeOutOfRoom(leave.room, String(leave.account), String(leave.account));

    return false;
  } catch (error) {
    if (!takeOutOwed(error)) return false;

    console.warn(`room ${leave.room}: the receiver has not taken account ${leave.account} out yet; it is asked again: ${String(error)}`);

    return true;
  }
}

/** One pass over the leaves the receiver still owes: each asked again, and written as carried out once it is. A
 * leave taken back meanwhile, the account let in again, is asked for no more. */
export async function finishOwedLeaves(): Promise<void> {
  for (const leave of await owedLeaves()) {
    if (!(await leaveOwed(leave))) continue;
    if (!(await leaveOnReceiver(leave))) await leaveCarriedOut(leave);
  }
}
