import { checkUnit, homeUnit, relationHolds } from "./account-service";
import { roomLeadership } from "./room-leadership";

import type { SignedIn } from "./accounts";

// Whether the reader governs a room (docs/web.md, 「Access」), judged as the receiver judges it (its
// `docs/receiver.md`, 「Who governs a room」): a leader of the room, or a head of a leader's unit or of a unit leading
// it, the administrator as anyone. A room no account and no unit leads is governed by nobody, and a login with no
// account governs no room. The room screen offers what governing grants by it: the delete of any message, the room's
// picture and, for the administrator, its removal. Every read that cannot be made answers no, so no control stands on
// a guess; the receiver judges each act again as it is asked.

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
 * account's private room and in a sealed one, which nobody governs from the console. A login with no account governs
 * none. */
export async function governsRoom(signed: SignedIn, roomId: number, changes: boolean): Promise<boolean> {
  if (!changes) return false;
  if (signed.id === null) return false;

  const reader = signed.id;
  const leadership = await roomLeadership(roomId).catch(() => null);

  if (leadership === null) return false;
  if (leadership.accounts.includes(reader)) return true;

  return await headsAny([...leadership.units, ...(await leadersUnits(leadership.accounts))], reader);
}

/** Whether `signed` holds `admin` on the room, as the relation store the receiver asks answers it, so a room nobody
 * leads yet is not left without anyone to act on it: it sets the room's avatar mode and unlinks the room. A store
 * that cannot be read answers no. */
export async function administersRoom(signed: SignedIn, roomId: number, changes: boolean): Promise<boolean> {
  if (!changes || signed.id === null) return false;

  return await relationHolds(`user:${signed.id}`, "admin", `receiver/room:${roomId}`).catch(() => false);
}
