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
import { onRoomReachChange, readableRooms } from "./room-reach";
import { unitAt } from "./units";

import type { SignedIn } from "./accounts";
import type { ReadableRooms } from "./room-reach";
import type { AvatarKind } from "#shared/types";
import type { H3Event } from "h3";

// Whose profile pictures a signed-in user sees (docs/web.md, 「Profile photos」): the pictures of what they share and
// nothing else — the rooms they read (「Access」), the people who share one of those rooms with them, as a sender who
// has stood in it or an account that is its member, their own identities, and the chat agents they see, their own and
// those filed under a person of a unit they head; a unit's agent is seen as the unit's people are, through the rooms
// it speaks in, and another account's agent, the platform's own among them, is seen in the same way, as a sender that
// has stood in a room the reader reads. An agent the agency files under neither an account nor a unit is seen
// nowhere: it is nobody's, and its picture is not asked for (docs/accounts.md, 「Whose BMO a supervisor is」). The
// administrator is judged alike, and sees besides the platform's own people, those linked
// to no account and speaking for no account's or unit's agent. A picture outside it answers as if it did not stand, so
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

// Whether the agency files a supervisor under someone, an account or an organisation unit. One it files under neither
// is nobody's: it is the platform's own no more than anyone else's.
function filed(supervisor: object): boolean {
  return supervisorOwner(supervisor) !== null;
}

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

    // An agent filed under nobody is seen nowhere, and a unit's is seen as the unit's people are, through the rooms
    // it speaks in.
    if (owner === null || owner.of !== "account") continue;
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

// Of `asked`, the people that are the platform's own: linked to no account, and the number of no chat agent filed under
// an account or a unit. Null where the account service or the agency cannot say, so no account's person is shown on a guess.
async function platformPeople(asked: readonly number[]): Promise<ReadonlySet<number> | null> {
  if (asked.length === 0) return new Set();

  const [links, supervisors, faces] = await Promise.all([
    senderLinks(asked).catch(() => null),
    agencyCall(agency().GET("/supervisors")).then((page) => page.items, () => null),
    agentFaces().catch(() => null)
  ]);

  if (links === null || supervisors === null || faces === null) return null;

  const someones = new Set(supervisors.filter(filed).map((supervisor) => supervisor.name));
  const anyones = new Set(links.map((link) => link.sender));

  for (const face of faces) {
    if (someones.has(face.name) && face.personId !== null) anyones.add(face.personId);
  }

  return new Set(asked.filter((person) => !anyones.has(person)));
}

// Whether each person asked about is the platform's own, kept a short while for the login and the services it was read
// of, as the people an account sees are, and forgotten wherever a change of the rooms an account reads is said.
const platformKept = new Map<string, { at: number; people: Map<number, Promise<boolean>> }>();

onRoomReachChange(() => platformKept.clear());

// The console's word that the accounts behind people's numbers moved: both readings are then stale, whose pictures
// whom and whether a person is the platform's own, and every tab reads its pictures again.
onConsoleEvent((event) => {
  if (event.name === SENDERS_WORD) {
    kept.clear();
    platformKept.clear();
  }
});

/** Of `asked`, the platform's own people as the administrator's login sees them; kept a short while for the login. */
export async function platformPeopleSeen(signed: SignedIn, asked: readonly number[], now: number = Date.now()): Promise<ReadonlySet<number>> {
  const key = [process.env.WEB_SERVER_ADDRESS ?? "", unitAt("AGENCY")?.address ?? "", unitAt("RECEIVER")?.address ?? "", signed.id ?? `login ${signed.name}`].join(" ");
  let held = platformKept.get(key);

  if (held === undefined || now - held.at >= KEPT_MS) {
    held = { at: now, people: new Map() };
    platformKept.set(key, held);
  }

  const people = held.people;
  const fresh = [...new Set(asked)].filter((person) => !people.has(person));

  if (fresh.length > 0) {
    const read = platformPeople(fresh);

    for (const person of fresh) people.set(person, read.then((platform) => platform?.has(person) ?? false));

    // A read that could not be made is kept for nobody, and the next picture asks again.
    void read.then((platform) => {
      if (platform === null) for (const person of fresh) people.delete(person);
    });
  }

  const verdicts = await Promise.all(asked.map(async (person) => [person, await people.get(person)!] as const));

  return new Set(verdicts.filter(([, platform]) => platform).map(([person]) => person));
}

/** The pictures a signed-in user sees, given the rooms they read: what they share, and for the administrator besides
 * the platform's own people of `asked`, the people whose pictures are asked about. */
export async function avatarReachOf(signed: SignedIn, rooms: ReadableRooms, asked: readonly number[] = []): Promise<AvatarReach> {
  const people = await peopleSeen(signed, rooms);

  if (!signed.administrator) return { rooms, people };

  const platform = await platformPeopleSeen(signed, asked.filter((person) => !people.has(person)));

  return { rooms, people: new Set([...people, ...platform]) };
}

/** The pictures the request's signed-in user sees, of the people whose pictures are asked about. */
export async function avatarReach(event: H3Event, asked: readonly number[] = []): Promise<AvatarReach> {
  return await avatarReachOf(await signedInUser(event), await readableRooms(event), asked);
}

/** Whether a reach holds a subject's picture. */
export function reaches(reach: AvatarReach, kind: AvatarKind, id: number): boolean {
  return kind === "room" ? reach.rooms.has(id) : reach.people.has(id);
}

/** Whether the request's signed-in user sees one subject's picture: a room's by the rooms they read alone, a person's
 * by the people they share a room with or find in their directory, where a picker shows them by name and unit, and for
 * the administrator a person of the platform's own besides. */
export async function seesAvatar(event: H3Event, kind: AvatarKind, id: number): Promise<boolean> {
  const rooms = await readableRooms(event);

  if (kind === "room") return rooms.has(id);

  const signed = await signedInUser(event);
  const reach = await avatarReachOf(signed, rooms, [id]);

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
