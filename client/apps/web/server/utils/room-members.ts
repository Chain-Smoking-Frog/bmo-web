import { memberMuteKey } from "#shared/member-mute";
import { wording } from "#shared/wording";

import { AccountRefusal, AccountServiceDown, senderLinks, shownName, userOf } from "./account-service";
import { roomAccounts, roomMute } from "./console-rooms";
import { fail } from "./fail";
import { RECEIVER_CODES } from "./receiver";
import { roomEntry } from "./room-entry";
import { roomStandingSupervisors, supervisorBotNumbers } from "./room-supervisors";
import { unitFetch } from "./units";

import type { SignedIn } from "./accounts";
import type { RoomChatMembers, RoomEntry, RoomMember, RoomMembersView, RoomMentionable } from "#shared/types";
import type { RoomMuteRead } from "./console-rooms";

// A room's members (docs/web.md, the room screen's members entry; docs/boundary.md, 「Calls the console makes」), by
// either road: the receiver's list of them as the chat service carrying the room read it, with the account service's
// word on which of their person numbers is a console user, and the accounts let into the room in the console. The
// receiver's published document carries neither route, so each call is made on the receiver's address as every unit
// call is, and its answer is read field by field. Beside them stands the do-not-wake mute of each member who has a
// number of their own in the room, which only a reader who may change it is told.

// The receiver's refusal of the members read that is a failure, with the pack's key for the sentence a person reads;
// every other code is said as every receiver route says it.
const MEMBER_CODES: Readonly<Record<string, string>> = {
  "members-unheld": "members.error.unheld"
};

// The receiver's refusals that say the room has no chat-service members, which is no failure: no chat service carries
// the room, or its chat service lists no members.
const NO_CHAT_MEMBERS: Readonly<Record<string, Exclude<RoomChatMembers, "listed">>> = {
  "record-only-room": "no-service",
  "members-unlisted": "unlisted"
};

// A member as the two roads give them, before their mute is read beside them.
type ListedMember = Omit<RoomMember, "muted" | "supervisor">;

/** One member row, beside every mute the receiver keeps under the numbers that stand in it. A person the chat service
 * lists under two numbers is one row, and both of those numbers' mutes belong to it (docs/web.md, the room screen's
 * members entry). */
interface MemberRow extends ListedMember {
  muteKeys: string[];
}
type ReadMember = Omit<ListedMember, "account" | "inConsole">;

/** What a room's chat service gave of its members: its list, and whether it gave one. */
export interface ReceivedMembers {
  members: ReadMember[];
  chatMembers: RoomChatMembers;
}

interface WireMember {
  person?: unknown;
  name?: unknown;
  statusMessage?: unknown;
}

interface WireMembers {
  members?: unknown;
}

function personOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function statusOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

// One member as the receiver answered them; a row with no name is no member a person can be shown.
function memberOf(row: WireMember): ReadMember | null {
  if (typeof row.name !== "string" || row.name.trim() === "") return null;

  const person = personOf(row.person);

  return { person, face: person, name: row.name, status: statusOf(row.statusMessage) };
}

/** The room's members as the receiver answers them, its refusal said in the pack's words; none, and why, for a room
 * with no chat-service members. */
export async function receivedMembers(roomId: number): Promise<ReceivedMembers> {
  let answer: WireMembers | null;

  try {
    answer = await unitFetch<WireMembers | null>("RECEIVER", `/rooms/${roomId}/members`, undefined, {
      codes: { ...RECEIVER_CODES, ...MEMBER_CODES }
    });
  } catch (error) {
    const code = (error as { data?: { code?: unknown } | null }).data?.code;
    const none = typeof code === "string" ? NO_CHAT_MEMBERS[code] : undefined;

    if (none !== undefined) return { members: [], chatMembers: none };

    throw error;
  }

  const rows = Array.isArray(answer?.members) ? (answer.members as WireMember[]) : [];

  return { members: rows.flatMap((row) => memberOf(row) ?? []), chatMembers: "listed" };
}

/** The names the room calls its members by, each under the person number the chat service lists them with: the name
 * the owner set for them where he set one (docs/web.md, the room screen's members entry). A room with no chat-service
 * members, or one whose list cannot be read, names nobody, and every line keeps the name it arrived with. */
export async function memberNames(roomId: number): Promise<Map<number, string>> {
  try {
    const { members } = await receivedMembers(roomId);

    return new Map(members.flatMap((member) => (member.person === null ? [] : [[member.person, member.name] as const])));
  } catch {
    return new Map();
  }
}

/** The accounts of the members whose person number is linked to a user who may sign in, by person number. */
async function consoleAccounts(people: readonly number[]): Promise<Map<number, string>> {
  try {
    const links = await senderLinks(people);

    return new Map(links.filter((link) => link.signsIn).map((link) => [link.sender, link.user]));
  } catch (error) {
    if (error instanceof AccountServiceDown) throw fail(503, wording("members.error.accounts_failed"));
    if (error instanceof AccountRefusal) throw fail(502, wording("members.error.accounts_failed"));

    throw error;
  }
}

// The accounts let into the room that its chat service does not list, each by the name it is shown by and the first
// number of the account's own, which its face is looked up under.
async function accountNames(accounts: readonly string[]): Promise<Map<string, { name: string; face: number | null }>> {
  try {
    const users = await Promise.all(accounts.map(async (account) => {
      const user = await userOf(account);

      return [account, user === null ? null : { name: shownName(user), face: user.senders[0] ?? null }] as const;
    }));

    return new Map(users.flatMap(([account, shown]) => (shown === null ? [] : [[account, shown] as const])));
  } catch (error) {
    if (error instanceof AccountServiceDown) throw fail(503, wording("members.error.accounts_failed"));
    if (error instanceof AccountRefusal) throw fail(502, wording("members.error.accounts_failed"));

    throw error;
  }
}

/** A room's members by either road: its chat service's, each marked with the console account they are where the
 * account service knows one and the numbers of one account standing as one row, then every account let in in the
 * console that its chat service does not list; and what its chat service gave of them. */
export async function roomMembers(roomId: number): Promise<{ members: MemberRow[]; chatMembers: RoomChatMembers }> {
  const [{ members, chatMembers }, inConsole] = await Promise.all([receivedMembers(roomId), roomAccounts(roomId)]);
  const people = [...new Set(members.flatMap((member) => member.person ?? []))];
  const linked = await consoleAccounts(people);
  const consoleKeys = new Set(inConsole.map((member) => member.account));
  const read = members.map((member) => {
    const account = member.person === null ? null : (linked.get(member.person) ?? null);

    return { ...member, account, inConsole: account !== null && consoleKeys.has(account), muteKeys: muteKeysOf({ person: member.person, account }) };
  });
  // One account stands in the list once, under the first number its chat service gave it. Its other numbers join the
  // row rather than draw the same person twice, and their mutes are read beside it.
  const rows: MemberRow[] = [];
  const standing = new Map<string, MemberRow>();

  for (const member of read) {
    const known = member.account === null ? undefined : standing.get(member.account);

    if (member.account === null || known === undefined) {
      if (member.account !== null) standing.set(member.account, member);

      rows.push(member);
      continue;
    }

    known.muteKeys = [...known.muteKeys, ...member.muteKeys];
  }

  const listed = new Set(read.flatMap((member) => member.account ?? []));
  const unlisted = inConsole.filter((member) => !listed.has(member.account)).map((member) => member.account);
  const names = await accountNames(unlisted);

  return {
    members: [
      ...rows,
      ...unlisted.flatMap((account) => {
        const shown = names.get(account);

        return shown === undefined ? [] : [{ person: null, face: shown.face, name: shown.name, status: null, account, inConsole: true, muteKeys: muteKeysOf({ person: null, account }) }];
      })
    ],
    chatMembers
  };
}

// What a reader may change of the room's people, and which of them stand muted there, by the route the receiver
// keeps each one's mute under.
interface MemberMutes {
  mayMute: boolean;
  byRoute: Map<string, boolean>;
}

function noMutes(): MemberMutes {
  return { mayMute: false, byRoute: new Map() };
}

// Where a member's mute stands, as the road names it: the family the receiver keeps it under and the number it keys
// it by there (`#shared/member-mute`), and nothing where the member has no number of their own to mute.
function muteKeysOf(member: { account: string | null; person: number | null }): string[] {
  const key = memberMuteKey(member);

  return key === null ? [] : [`${key.family}/${key.key}`];
}

// The route the receiver keeps one mute at, from the key naming its family and number.
function muteRoute(room: number, key: string): string {
  return `/rooms/${room}/${key}/mutes`;
}

// Whether a row stands muted, of the mutes read beside it: true wherever one of its numbers is held back, false
// where every one of them stands free, and nothing where none could be read.
function mutedOf(member: MemberRow, read: ReadonlyMap<string, boolean>, room: number): boolean | null {
  const answers = member.muteKeys.map((key) => read.get(muteRoute(room, key)) ?? null).filter((one) => one !== null);

  return answers.length === 0 ? null : answers.some((one) => one === true);
}

// One member's mute as the receiver answers it, or none where it could not be read: a route it does not serve
// yet, a receiver that does not answer. Nothing is then said of that member and no control stands for them
// (docs/boundary.md, 「Gaps the console meets」), the same rule every check of the room's people follows: a check
// that cannot be made offers nothing.
function askMute(at: string, by: string): Promise<RoomMuteRead | null> {
  return roomMute(at, by).catch(() => null);
}

/** What the reader may set of the room's people, and whose words already stand held back from waking there. The
 * mute is the receiver's own setting and the receiver says of its own accord whether the asking login writes it
 * (docs/web.md, the room screen's members entry), so the console asks wherever a room stands open to a login that
 * has an account of its own — a private room, a sealed one and a login standing before the account model are asked
 * nothing. One member's read carries the answer for every member, since it turns on the asking account and not on
 * the member, so the rest are asked only where the first says the login writes here. */
async function memberMutes(signed: SignedIn, roomId: number, members: readonly MemberRow[], entry: RoomEntry): Promise<MemberMutes> {
  const keys = [...new Set(members.flatMap((member) => member.muteKeys))];

  if (signed.id === null || keys.length === 0 || !entry.leaves) return noMutes();

  const routes = keys.map((key) => muteRoute(roomId, key));

  const by = String(signed.id);
  const first = await askMute(routes[0]!, by);

  if (first === null || !first.mayWrite) return noMutes();

  // A member the receiver mutes nowhere keeps no switch, as one whose mute could not be read keeps none.
  const rest = await Promise.all(routes.slice(1).map((at) => askMute(at, by)));
  const held = new Map<string, boolean>();

  for (const [place, one] of [first, ...rest].entries()) {
    if (one !== null && one.mutable) held.set(routes[place]!, one.muted);
  }

  return { mayMute: true, byRoute: held };
}

/** A room's members with what its chat service gave of them, what the reader may do to its people, whose words
 * stand held back from waking a supervisor there where the reader may change it, and the supervisors standing in the
 * room: one whose bot is among the people is that member's own, matched by the number its bot account stands under,
 * and every other one is listed after the people. */
export async function roomMembersView(signed: SignedIn, roomId: number): Promise<RoomMembersView> {
  const listed = roomMembers(roomId);
  const standing = roomStandingSupervisors(roomId);
  const [{ members, chatMembers }, entry, supervisors, bots] = await Promise.all([
    listed,
    roomEntry(signed, roomId, listed),
    standing,
    standing.then(supervisorBotNumbers)
  ]);
  const mutes = await memberMutes(signed, roomId, members, entry);
  const supervisorOf = (member: MemberRow) => (member.person === null ? null : (bots.get(String(member.person)) ?? null));
  const rows = members.map((member) => ({
    person: member.person,
    face: member.face,
    name: member.name,
    status: member.status,
    account: member.account,
    inConsole: member.inConsole,
    // The row stands muted wherever the receiver holds a mute under any of the numbers in it; a row none of whose
    // mutes could be read says nothing, as a check that cannot be made offers nothing.
    muted: mutedOf(member, mutes.byRoute, roomId),
    supervisor: supervisorOf(member)
  }));
  const asMembers = new Set(rows.flatMap((row) => (row.supervisor === null ? [] : [row.supervisor.name])));

  return {
    members: rows,
    chatMembers,
    entry,
    mayMute: mutes.mayMute,
    supervisors: supervisors.filter((one) => !asMembers.has(one.name))
  };
}

/** Whom a room offers an @: its members by either road, each by the name the room shows them by, the supervisors' own
 * bot accounts left out. It reads neither mutes nor the right to let people in, which the members sheet needs and this
 * list does not. The reader's own account is left out, a person never being offered themselves. */
export async function roomMentionable(roomId: number, reader: SignedIn): Promise<RoomMentionable> {
  const [{ members }, bots] = await Promise.all([roomMembers(roomId), roomStandingSupervisors(roomId).then(supervisorBotNumbers)]);

  return {
    people: members
      .filter((member) => member.person === null || !bots.has(String(member.person)))
      .filter((member) => member.account === null || reader.id === null || member.account !== String(reader.id))
      .map((member) => ({ name: member.name, person: member.person, face: member.face, account: member.account }))
  };
}
