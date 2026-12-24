import { ROOM_REACH_REFRESH_MS } from "#shared/config";
import { mayRead, mayWrite } from "#shared/sections";

import { administersForRinging, LoginAccounts, usersForRinging } from "./login-accounts";
import { questionRoomOf } from "./owner";
import { roomsReadBy } from "./room-reach";
import { sectionAccessOf } from "./section-access";

import type { SectionAccessMap } from "#shared/sections";
import type { SignedIn } from "./accounts";
import type { LoginAccountsDeps } from "./login-accounts";

// Whose devices a room's message rings (docs/web.md, 「Notifications」): an account's, where its room list holds the
// room — its own rooms, the administrator's as anyone's. Each login is read as the account it signs in as
// (`LoginAccounts`), and the rooms its list holds are read again at most every `ROOM_REACH_REFRESH_MS`.

export interface RoomHearersDeps extends LoginAccountsDeps {
  // The rooms a login's list holds.
  listed: (signed: SignedIn) => Promise<ReadonlySet<number>>;
}

/** The rooms a login's list holds, as the console's room list reads them. */
export async function listedRoomsOf(signed: SignedIn): Promise<ReadonlySet<number>> {
  return await roomsReadBy(signed);
}

export class RoomHearers {
  private readonly accounts: LoginAccounts;
  private readonly rooms = new Map<string, { at: number; read: Promise<ReadonlySet<number>> }>();

  constructor(private readonly deps: RoomHearersDeps) {
    this.accounts = new LoginAccounts(deps);
  }

  /** Whether a room's message rings the devices of a login. */
  async hears(login: string, room: number): Promise<boolean> {
    const now = this.deps.now();
    let held = this.rooms.get(login);

    if (held === undefined || now - held.at >= this.deps.holdMs) {
      held = { at: now, read: this.accounts.of(login, now).then((signed) => this.deps.listed(signed)) };
      this.rooms.set(login, held);
      // A read that failed is not kept, so the next message asks again.
      held.read.catch(() => this.rooms.delete(login));
    }

    return (await held.read).has(room);
  }
}

/** The hearers the console's own ear rings by: the users read on the console's own token, and each account's
 * standing asked of the relation check for that account. */
export function roomHearers(): RoomHearers {
  return new RoomHearers({
    users: usersForRinging,
    administers: administersForRinging,
    listed: listedRoomsOf,
    now: Date.now,
    holdMs: ROOM_REACH_REFRESH_MS
  });
}

/** The console sections an account may use. */
type SectionsRead = (account: string) => Promise<SectionAccessMap>;

/** Whether a login may answer a question put to a person: one naming an account by that account alone, and one naming
 * none by whoever writes the live section, the reach the question routes act on (docs/web.md, 「A question naming the
 * account that answers it is that account's alone」). */
async function answersQuestion(signed: SignedIn, addressee: string | null, sections: SectionsRead): Promise<boolean> {
  const key = signed.id === null ? null : String(signed.id);

  if (addressee !== null) return key === addressee;
  if (signed.administrator) return true;

  return key !== null && mayWrite(await sections(key), "live");
}

/** The account whose items alone a login may see, as the TODO routes narrow it (docs/web.md, the TODO panel's section):
 * null, the whole board, for the administrator and a reader of the live section. Sections that could not be read leave
 * the login its own items. */
async function boardOf(signed: SignedIn, account: number, sections: SectionsRead): Promise<number | null> {
  if (signed.administrator) return null;

  const wholeBoard = await sections(String(account)).then((access) => mayRead(access, "live"), () => false);

  return wholeBoard ? null : account;
}

export interface QuestionHearerDeps extends LoginAccountsDeps {
  sections: SectionsRead;
  /** The room an account's questions are answered in. */
  room: (account: number | null) => Promise<number | null>;
}

/** Where a login answers a question put to the account it names, or to whoever answers the questions naming none:
 * null for a login that may not answer it, and a null room where its room could not be read. `board` is the account whose
 * items alone the login may see, null where it sees every item. */
export type QuestionHearer = (login: string, addressee: string | null) => Promise<{ room: number | null; board: number | null } | null>;

export function questionHearer(deps: QuestionHearerDeps = {
  users: usersForRinging,
  administers: administersForRinging,
  now: Date.now,
  holdMs: ROOM_REACH_REFRESH_MS,
  sections: async (account) => await sectionAccessOf(account, { key: account }),
  room: questionRoomOf
}): QuestionHearer {
  const accounts = new LoginAccounts(deps);

  return async (login, addressee) => {
    const signed = await accounts.of(login);

    if (signed.id === null || !(await answersQuestion(signed, addressee, deps.sections))) return null;

    return { room: await deps.room(signed.id).catch(() => null), board: await boardOf(signed, signed.id, deps.sections) };
  };
}
