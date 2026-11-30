import { checkUnit, homeUnit } from "./account-service";
import { receiver, receiverCall } from "./receiver";
import { ledByNoOne, roomLeadership, supervisorUnits } from "./room-leadership";

import type { SignedIn } from "./accounts";

// Whether the reader governs a room (docs/web.md, 「Access」), judged as the receiver judges it (its
// `docs/receiver.md`, 「Who governs a room」): a leader of the room, a head of a leader's unit or of a unit leading it,
// or the administrator in a room no account and no unit leads. The room screen offers what governing grants by it: the
// delete of any message, the room's picture and, for the administrator, its removal. Every read that cannot be made
// answers no, so no control stands on a guess; the receiver judges each act again as it is asked.

/** The supervisors the room names, read only where the leaders' answer names no units. */
async function namedSupervisors(roomId: number): Promise<readonly string[]> {
  const room = await receiverCall(receiver().GET("/rooms/{roomId}", { params: { path: { roomId } } }));

  return room.supervisors;
}

/** The unit each leading account stands in, of those the account service places in one. */
async function leadersUnits(leaders: readonly number[]): Promise<number[]> {
  const units = await Promise.all(leaders.map(async (leader) => (await homeUnit(String(leader)).catch(() => null))?.unit.id ?? null));

  return units.filter((unit): unit is number => unit !== null);
}

async function headsAny(units: readonly number[], user: number): Promise<boolean> {
  const answers = await Promise.all([...new Set(units)].map(async (unit) => await checkUnit(unit, user).catch(() => false)));

  return answers.some(Boolean);
}

/** Whether `signed` governs the room. `changes` is whether the login may change the room at all, false in another
 * account's private room and in a sealed one, which nobody governs from the console. A console login standing before
 * the account model is the deployment acting as itself and governs every room it may change. */
export async function governsRoom(signed: SignedIn, roomId: number, changes: boolean): Promise<boolean> {
  if (!changes) return false;
  if (signed.id === null) return true;

  const reader = signed.id;
  const leadership = await roomLeadership(roomId, async () => await namedSupervisors(roomId), supervisorUnits).catch(() => null);

  if (leadership === null) return false;
  if (leadership.accounts.includes(reader)) return true;
  if (ledByNoOne(leadership)) return signed.administrator;

  return await headsAny([...leadership.units, ...(await leadersUnits(leadership.accounts))], reader);
}
