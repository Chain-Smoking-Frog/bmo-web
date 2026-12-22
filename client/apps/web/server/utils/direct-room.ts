import { ROOM_TITLE_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

import { AccountRefusal, AccountServiceDown } from "./account-service";
import { supervisorsOwnedBy } from "./axes";
import { accountRooms, recordNameOf, roomAccounts } from "./console-rooms";
import { fail } from "./fail";
import { ownerKeyOf } from "./owner-key";
import { receiverRooms } from "./receiver";
import { messengerRoom } from "./room-entry";
import { roomsLeft } from "./room-leaves";
import { openedWith } from "./room-opening";
import { roomLines } from "./room-pairs";
import { mayTalkWith } from "./talk";

import type { SignedIn } from "./accounts";
import type { RoomAdded } from "#shared/types";

// The room two people talk in alone (docs/web.md, the room screen's section on opening a room and letting people in):
// the one they already share, else one opened for them.

async function requireTalk(signed: SignedIn, user: string): Promise<void> {
  const key = ownerKeyOf(signed);
  let allowed: boolean;

  try {
    allowed = key !== null && (await mayTalkWith(signed.id, user, key));
  } catch (error) {
    if (error instanceof AccountServiceDown) throw fail(503, wording("members.error.accounts_failed"));
    if (!(error instanceof AccountRefusal)) throw error;
    // The service refuses the members to a reader who stands in no company, who may talk with nobody.
    if (error.status !== 403) throw fail(502, wording("members.error.entry_failed"));

    allowed = false;
  }

  if (!allowed) throw fail(403, wording("room.error.direct_forbidden"));
}

/** The rooms an account is a member of, but those it left whose membership the receiver has yet to take away. */
async function roomsHeld(account: number): Promise<number[]> {
  const [rooms, { pending }] = await Promise.all([accountRooms(account), roomsLeft(account)]);

  return rooms.filter((room) => !pending.has(room));
}

/** The console room of the two accounts alone, the one last spoken in where several stand; null where none does. */
async function standingRoom(one: number, other: number): Promise<RoomAdded | null> {
  const [mine, theirs, page, lines] = await Promise.all([roomsHeld(one), roomsHeld(other), receiverRooms(), roomLines()]);
  const shared = new Set(mine.filter((room) => theirs.includes(room)));
  const spoken = new Map(page.items.map((room) => [room.id, room.lastMessageAt ?? 0]));
  const candidates = lines.filter((line) => shared.has(line.id) && !line.private).sort((a, b) => (spoken.get(b.id) ?? 0) - (spoken.get(a.id) ?? 0));
  const both = [String(one), String(other)];

  for (const line of candidates) {
    const [members, messenger] = await Promise.all([roomAccounts(line.id), messengerRoom(line.id)]);

    if (!messenger && members.length === both.length && members.every((member) => both.includes(member.account))) {
      return { chatId: line.id, title: line.title };
    }
  }

  return null;
}

/** The room the signed-in account talks with `user` in alone: the one standing, else one opened as any console room is,
 * named after the two and answered by the opener's first supervisor. Refused before anything is made where the two may
 * not talk or a new room would have no supervisor of the opener's. */
export async function directRoom(signed: SignedIn, user: string): Promise<RoomAdded> {
  if (signed.id === null) throw fail(403, wording("room.error.no_account"));

  await requireTalk(signed, user);

  const standing = await standingRoom(signed.id, Number(user));

  if (standing !== null) return standing;

  const own = (await supervisorsOwnedBy(signed.id))[0];

  if (own === undefined) throw fail(409, wording("room.error.open_no_bmo"));

  const names = await Promise.all([recordNameOf(signed.id), recordNameOf(Number(user))]);
  const title = [names[0] ?? signed.name, names[1] ?? user].join(", ").slice(0, ROOM_TITLE_LIMIT);

  return await openedWith(signed, title, [own.name], [user], []);
}
