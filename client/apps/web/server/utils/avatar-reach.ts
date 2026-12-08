import { checkUnit, homeUnit, senderLinks, userOf, usersSenders } from "./account-service";
import { signedInUser } from "./accounts";
import { agency, agencyCall } from "./agency";
import { agentFaces } from "./agent-faces";
import { supervisorOwner } from "./agent-ownership";
import { avatarRows } from "./avatars";
import { roomAccounts } from "./console-rooms";
import { SENDERS_WORD, onConsoleEvent } from "./console-events";
import { receiver, receiverCall } from "./receiver";
import { inDirectoryOf } from "./people-faces";
import { readableRooms } from "./room-reach";

import type { SignedIn } from "./accounts";
import type { ReadableRooms } from "./room-reach";
import type { AvatarKind } from "#shared/types";
import type { H3Event } from "h3";

// Whose profile pictures a signed-in user sees (docs/web.md, 「Profile photos」): the pictures of what they share and
// nothing else — the rooms they read (「Access」), the people who share one of those rooms with them, as a sender who
// has stood in it or an account that is its member, their own identities, and the chat agents they see, their own and
// those filed under a person of a unit they head; another account's agent, the platform's own among them, is seen as
// a sender that has stood in a room the reader reads. An agent the agency files under no account is seen nowhere: it
// is nobody's, and its picture is not asked for (docs/accounts.md, 「Whose BMO a supervisor is」). The administrator is
// judged alike: a person linked to no account is nobody's, and he sees them only where they share a room he reads.
// A picture outside it answers as if it did not stand, so
// nobody learns another company's people or rooms from the list of pictures.

/** The pictures a reader sees: the rooms and the people named. */
export interface AvatarReach {
  rooms: ReadonlySet<number>;
  people: ReadonlySet<number>;
}

// The people an account sees, kept a short while for the rooms it was read for, since every picture a screen draws
// asks again.
const KEPT_MS = 30_000;
const kept = new Map<number, { at: number; rooms: string; people: Promise<ReadonlySet<number>> }>();

// The senders an account's identities are, none where the account service does not answer.
async function sendersOf(account: number): Promise<readonly number[]> {
  return (await userOf(account).catch(() => null))?.senders ?? [];
}

// Whether `head` heads the unit `person` stands in, or a unit above it, as the account service's unit check says; not
// where either cannot be read, so no picture is shown on a guess.
async function headsPersonOf(head: number, person: number): Promise<boolean> {
  const unit = await homeUnit(String(person)).catch(() => null);

  if (unit === null) return false;

  return await checkUnit(unit.unit.id, head).catch(() => false);
}

/** The people `account` shares something with: every sender that has stood in a room of `rooms`, the identities of
 * every account a member of one of them, its own identities, and the person number each chat agent it sees speaks
 * under — the supervisors filed under its account, and those filed under a person of a unit it heads. */
export async function peopleSeenBy(account: number, rooms: ReadonlySet<number>): Promise<ReadonlySet<number>> {
  const [listed, supervisors, faces, own] = await Promise.all([
    receiverCall(receiver().GET("/rooms")).then((page) => page.items, () => []),
    agencyCall(agency().GET("/supervisors")).then((page) => page.items, () => []),
    agentFaces().catch(() => []),
    sendersOf(account)
  ]);
  const people = new Set<number>(own);

  for (const room of listed) {
    if (rooms.has(room.id)) for (const sender of room.senders) people.add(sender);
  }

  const members = new Set<number>();

  for (const room of rooms) {
    for (const member of await roomAccounts(room).catch(() => [])) members.add(Number(member.account));
  }

  members.delete(account);

  for (const member of members) {
    for (const sender of await sendersOf(member)) people.add(sender);
  }

  const seen = new Set<string>();
  const headed = new Map<number, Promise<boolean>>();

  for (const supervisor of supervisors) {
    const owner = supervisorOwner(supervisor);

    // An agent filed under nobody is seen nowhere.
    if (owner === null) continue;
    if (owner.id === account) {
      seen.add(supervisor.name);
      continue;
    }

    if (!headed.has(owner.id)) headed.set(owner.id, headsPersonOf(account, owner.id));
    if (await headed.get(owner.id)!) seen.add(supervisor.name);
  }

  for (const face of faces) {
    if (seen.has(face.name) && face.personId !== null) people.add(face.personId);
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
  return { rooms, people: await peopleSeen(signed, rooms) };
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
  const rooms = await readableRooms(event);

  if (kind === "room") return rooms.has(id);

  const signed = await signedInUser(event);
  const reach = await avatarReachOf(signed, rooms);

  return reaches(reach, kind, id) || (await sharesOneFace(reach.people, id)) || (await inDirectoryOf(signed, id));
}

// Whether the picture under `person` is one set in the console and `person` belongs to an account some number of which
// the reader already sees. A face is the account's rather than the one number it was set on, so its address may name
// another number of that account; a picture a chat service handed in under that number is no face, so it, and
// anything else beyond the account's own face, is not reached by it, nor is anything where the account service cannot
// answer.
async function sharesOneFace(people: ReadonlySet<number>, person: number): Promise<boolean> {
  const kept = (await avatarRows()).find((picture) => picture.kind === "person" && picture.id === person);

  if (kept?.set !== true) return false;

  const [link] = await senderLinks([person]).catch(() => []);
  const account = link === undefined ? Number.NaN : Number(link.user);

  if (!Number.isSafeInteger(account)) return false;

  const [held] = await usersSenders([account]).catch(() => []);

  return held?.senders.some((sender) => people.has(sender)) ?? false;
}
