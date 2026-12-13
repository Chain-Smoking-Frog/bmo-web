import { userOf, usersSenders } from "./account-service";
import { signedInUser } from "./accounts";
import { consoleUserOf } from "./avatars";
import { roomAccounts } from "./console-rooms";
import { SENDERS_WORD, onConsoleEvent } from "./console-events";
import { inDirectoryOf } from "./people-faces";
import { readableRooms, readsRoom } from "./room-reach";
import { partnerIn, roomLines } from "./room-pairs";

import type { SignedIn } from "./accounts";
import type { ReadableRooms } from "./room-reach";
import type { AvatarKind } from "#shared/types";
import type { H3Event } from "h3";

// Whose room and person pictures a signed-in user sees (docs/web.md, 「Profile photos」): the pictures of what they
// share and nothing else — the rooms they read (「Access」), the people who share one of those rooms with them, as a
// sender who has stood in it or an account that is its member, and their own identities. A chat agent's face is
// answered by its name, to the readers its own route names (`agent-faces.ts`). The administrator is judged alike: a
// person linked to no account is nobody's, and he sees them only where they share a room he reads. A picture outside
// it answers as if it did not stand, so nobody learns another company's people or rooms from the list of pictures.

/** The pictures a reader sees: the rooms and the people named, and the numbers the reader holds themselves, by which a
 * one-to-one tells the reader from the person it is with. */
export interface AvatarReach {
  rooms: ReadonlySet<number>;
  people: ReadonlySet<number>;
  own: ReadonlySet<number>;
}

// The people an account sees, kept a short while for the rooms it was read for, since every picture a screen draws
// asks again.
const KEPT_MS = 30_000;
const kept = new Map<number, { at: number; rooms: string; people: Promise<ReadonlySet<number>> }>();

// The senders an account's identities are, none where the account service does not answer.
async function sendersOf(account: number): Promise<readonly number[]> {
  return (await userOf(account).catch(() => null))?.senders ?? [];
}

/** The people `account` shares something with: every sender that has stood in a room of `rooms`, the other person of a
 * one-to-one among them, the identities of every account a member of one of them, and its own identities. */
export async function peopleSeenBy(account: number, rooms: ReadonlySet<number>): Promise<ReadonlySet<number>> {
  const [listed, own] = await Promise.all([roomLines(), sendersOf(account)]);
  const people = new Set<number>(own);
  const mine = new Set<number>(own);

  for (const room of listed) {
    if (!rooms.has(room.id)) continue;

    for (const sender of room.senders) people.add(sender);

    // The other person of a one-to-one the reader reads, who may never have spoken in it.
    const partner = room.pair === null || room.private ? null : partnerIn(room.pair, mine);

    if (partner !== null) people.add(partner);
  }

  const members = new Set<number>();

  for (const room of rooms) {
    for (const member of await roomAccounts(room).catch(() => [])) members.add(Number(member.account));
  }

  members.delete(account);

  for (const member of members) {
    for (const sender of await sendersOf(member)) people.add(sender);
  }

  return people;
}

/** The people a signed-in user sees, given the rooms they read; kept a short while for the same rooms. */
export async function peopleSeen(signed: SignedIn, rooms: ReadonlySet<number>, now: number = Date.now()): Promise<ReadonlySet<number>> {
  if (signed.id === null) return new Set();

  const account = signed.id;
  const signature = [...rooms].sort((one, other) => one - other).join(",");
  const held = kept.get(account);

  if (held !== undefined && held.rooms === signature && now - held.at < KEPT_MS) return await held.people;

  const people = peopleSeenBy(account, rooms);

  kept.set(account, { at: now, rooms: signature, people });
  people.catch(() => kept.delete(account));

  return await people;
}

// The console's word that the accounts behind people's numbers moved: whose pictures whom is then stale, and every
// tab reads its pictures again.
onConsoleEvent((event) => {
  if (event.name === SENDERS_WORD) kept.clear();
});

/** The pictures a signed-in user sees, given the rooms they read: what they share, the administrator as anyone. */
export async function avatarReachOf(signed: SignedIn, rooms: ReadableRooms): Promise<AvatarReach> {
  const [people, own] = await Promise.all([peopleSeen(signed, rooms), signed.id === null ? [] : sendersOf(signed.id)]);

  return { rooms, people, own: new Set(own) };
}

/** The pictures the request's signed-in user sees. */
export async function avatarReach(event: H3Event): Promise<AvatarReach> {
  return await avatarReachOf(await signedInUser(event), await readableRooms(event));
}

/** Whether a reach holds a subject's picture. */
export function reaches(reach: AvatarReach, kind: AvatarKind, id: number): boolean {
  return kind === "room" ? reach.rooms.has(id) : reach.people.has(id);
}

/** Whether the request's signed-in user sees one subject's picture: a room's by the rooms they read alone, a person's
 * by the people they share a room with or find in their directory, where a picker shows them by name and unit. */
export async function seesAvatar(event: H3Event, kind: AvatarKind, id: number): Promise<boolean> {
  if (kind === "room") return await readsRoom(event, id);

  const rooms = await readableRooms(event);
  const signed = await signedInUser(event);
  const reach = await avatarReachOf(signed, rooms);

  return reaches(reach, kind, id) || (await sharesOneFace(reach.people, id)) || (await inDirectoryOf(signed, id));
}

// Whether `person` is a console user's number, some number of which account the reader already sees. A console
// user's face is the picture the account registered, which every number it holds serves alike and nothing else does,
// so seeing one number of the account reaches the face under any other; nothing is reached for anyone else's number,
// whose numbers each serve their own chat service's picture, nor where the account service cannot answer.
async function sharesOneFace(people: ReadonlySet<number>, person: number): Promise<boolean> {
  const account = await consoleUserOf(person).catch(() => null);

  if (account === null) return false;

  const [held] = await usersSenders([account]).catch(() => []);

  return held?.senders.some((sender) => people.has(sender)) ?? false;
}
