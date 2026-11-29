import { wording } from "#shared/wording";

import { AccountRefusal, AccountServiceDown, senderLinks, shownName, userOf } from "./account-service";
import { roomAccountGrants, roomAccounts } from "./console-rooms";
import { fail } from "./fail";
import { RECEIVER_CODES } from "./receiver";
import { roomEntry } from "./room-entry";
import { unitFetch } from "./units";

import type { SignedIn } from "./accounts";
import type { RoomChatMembers, RoomEntry, RoomGrants, RoomMember, RoomMembersView } from "#shared/types";
import type { RoomGrantsRead } from "./console-rooms";

// A room's members (docs/web.md, the room screen's members entry; docs/boundary.md, 「Calls the console makes」), by
// either road: the receiver's list of them as the chat service carrying the room read it, with the account service's
// word on which of their person numbers is a console user, and the accounts let into the room in the console. The
// receiver's published document carries neither route, so each call is made on the receiver's address as every unit
// call is, and its answer is read field by field. Beside them stand the rights each account holds in the room, which
// only a reader who may change them is told.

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

// A member as the two roads give them, before what they may do in the room is read beside them.
type ListedMember = Omit<RoomMember, "grants">;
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

  return { person: personOf(row.person), name: row.name, status: statusOf(row.statusMessage) };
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

// The names of the accounts let into the room that its chat service does not list, each by the name it is shown by.
async function accountNames(accounts: readonly string[]): Promise<Map<string, string>> {
  try {
    const users = await Promise.all(accounts.map(async (account) => {
      const user = await userOf(account);

      return [account, user === null ? null : shownName(user)] as const;
    }));

    return new Map(users.flatMap(([account, name]) => (name === null ? [] : [[account, name] as const])));
  } catch (error) {
    if (error instanceof AccountServiceDown) throw fail(503, wording("members.error.accounts_failed"));
    if (error instanceof AccountRefusal) throw fail(502, wording("members.error.accounts_failed"));

    throw error;
  }
}

/** A room's members by either road: its chat service's, each marked with the console account they are where the
 * account service knows one, then every account let in in the console that its chat service does not list; and what
 * its chat service gave of them. */
export async function roomMembers(roomId: number): Promise<{ members: ListedMember[]; chatMembers: RoomChatMembers }> {
  const [{ members, chatMembers }, inConsole] = await Promise.all([receivedMembers(roomId), roomAccounts(roomId)]);
  const people = [...new Set(members.flatMap((member) => member.person ?? []))];
  const linked = await consoleAccounts(people);
  const consoleKeys = new Set(inConsole.map((member) => member.account));
  const read = members.map((member) => {
    const account = member.person === null ? null : (linked.get(member.person) ?? null);

    return { ...member, account, inConsole: account !== null && consoleKeys.has(account) };
  });
  const listed = new Set(read.flatMap((member) => member.account ?? []));
  const unlisted = inConsole.filter((member) => !listed.has(member.account)).map((member) => member.account);
  const names = await accountNames(unlisted);

  return {
    members: [
      ...read,
      ...unlisted.flatMap((account) => {
        const name = names.get(account);

        return name === undefined ? [] : [{ person: null, name, status: null, account, inConsole: true }];
      })
    ],
    chatMembers
  };
}

// What a reader may change of the room's people, and what each account among them is allowed to do there.
interface MemberRights {
  mayGrant: boolean;
  byAccount: Map<string, RoomGrants>;
}

function noRights(): MemberRights {
  return { mayGrant: false, byAccount: new Map() };
}

// One member's rights as the receiver answers them, or none where it could not be asked: a route it does not serve
// yet, a row it does not hold, a receiver that does not answer. Nothing is then said of a member's rights and no
// control stands for them (docs/boundary.md, 「Gaps the console meets」), the same rule every permission check of the
// room's people follows: a check that cannot be made offers nothing.
function readRights(room: number, account: string, by: string): Promise<RoomGrantsRead | null> {
  return roomAccountGrants(room, account, by).catch(() => null);
}

/** What the reader may hand a member, and what each account among the room's people already holds. The receiver keeps
 * these beside the membership and says of its own accord whether the asking login writes them (docs/web.md, the room
 * screen's members entry), so it is asked only where the room's people are this login's to change in the console at
 * all and it stands as an account. One member's read carries the answer for every member, so the rest are asked only
 * where the first says the login writes here. */
async function memberRights(signed: SignedIn, roomId: number, members: readonly ListedMember[], entry: RoomEntry): Promise<MemberRights> {
  const accounts = [...new Set(members.flatMap((member) => member.account ?? []))];

  // Where the check of the room's people offers this login nothing, they are not its to change in the console at all:
  // a private room, a sealed one, a login standing before the account model or writing nowhere here, one whose company
  // is not the room's. A member's rights are no business of such a reader, and the receiver is not asked.
  if (signed.id === null || accounts.length === 0 || !(entry.letIn || entry.takeOut)) return noRights();

  const by = String(signed.id);
  const first = await readRights(roomId, accounts[0]!, by);

  if (first === null || !first.mayWrite) return noRights();

  const held = new Map<string, RoomGrants>([[accounts[0]!, { letIn: first.letIn, takeOut: first.takeOut }]]);
  const rest = await Promise.all(accounts.slice(1).map((account) => readRights(roomId, account, by)));

  for (const [place, one] of rest.entries()) {
    if (one !== null) held.set(accounts[place + 1]!, { letIn: one.letIn, takeOut: one.takeOut });
  }

  return { mayGrant: true, byAccount: held };
}

/** A room's members with what its chat service gave of them, what the reader may do to its people, and the rights each
 * account among them holds where the reader may change them. */
export async function roomMembersView(signed: SignedIn, roomId: number): Promise<RoomMembersView> {
  const listed = roomMembers(roomId);
  const [{ members, chatMembers }, entry] = await Promise.all([listed, roomEntry(signed, roomId, listed)]);
  const rights = await memberRights(signed, roomId, members, entry);

  return {
    members: members.map((member) => ({ ...member, grants: member.account === null ? null : (rights.byAccount.get(member.account) ?? null) })),
    chatMembers,
    entry,
    mayGrant: rights.mayGrant
  };
}
