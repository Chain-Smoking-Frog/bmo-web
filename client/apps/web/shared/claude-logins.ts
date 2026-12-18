import type { Translate } from "./wording";

// What a Claude login is called on a screen (docs/web.md, 「System and organisation」, the supply tab). The agency names a login
// it is asked to name in one of two ways: the platform's `claude-NN`, one number past every login the platform holds,
// and a person's own `u<account>-claude-NN`, their account in front and one past their own. Either is the agency's
// code, never a word a person reads: a screen numbers the logins of one list against each other instead, from 01, so
// no two rows of a list ever read alike, and a name the agency made never stands as it is written. Only a name a
// person gave stands as they wrote it.
//
// This changes nothing of what a login is called inside the agency or how it is addressed: the name, the id and the
// credential path are read as the agency wrote them and go back as they came. Only the label a person reads is
// derived here.

/** One login as the numbering reads it: what it is addressed by, what it is called, and whose it is. */
export interface LoginRow {
  id: string;
  name: string;
  // The person the login belongs to, or null where it is the platform's own. Absent where the screen is not told
  // whose it is, which is not the same as the platform's.
  userId?: number | string | null;
}

// The names the agency gives a login it names itself: `claude-` and the number it counted to, a person's own account
// in front of theirs.
const NUMBERED_NAME = /^(?:u([0-9]+)-)?claude-0*([1-9][0-9]*)$/;

/** The owner key of the logins no one owns. */
export const NO_OWNER = "none";

/** The number the agency put in a login's name, or null where its name carries none. */
export function namedLoginNumber(name: string): number | null {
  const counted = NUMBERED_NAME.exec(name.trim());

  return counted === null ? null : Number(counted[2]);
}

/** The account a login belongs to, as the screen is told it: a person by their number, the platform where no person
 * owns it. Where the screen is not told, a name the agency made for a person's own login says whose it is, and any
 * other name says nothing, which is null. */
export function loginOwnerKey(login: LoginRow): string | null {
  if (login.userId === undefined) {
    const person = NUMBERED_NAME.exec(login.name.trim())?.[1];

    return person === undefined ? null : `user:${person}`;
  }

  return login.userId === null ? NO_OWNER : `user:${String(login.userId)}`;
}

/** Each numbered login's own number, by its id, counted once over the whole list so that no two of its rows share
 * one: the logins of one account stand together, the accounts in the order they first appear in the list, each
 * account's own in the order the agency's numbers run. A login whose name numbers nothing holds no number here. */
export function loginNumbers(logins: readonly LoginRow[]): Map<string, number> {
  const ofOwner = new Map<string | null, LoginRow[]>();

  for (const login of logins) {
    if (namedLoginNumber(login.name) === null) continue;

    const owner = loginOwnerKey(login);
    const own = ofOwner.get(owner);

    if (own === undefined) ofOwner.set(owner, [login]);
    else own.push(login);
  }

  const numbers = new Map<string, number>();

  for (const own of ofOwner.values()) {
    own.sort((one, other) => (namedLoginNumber(one.name) ?? 0) - (namedLoginNumber(other.name) ?? 0) || one.name.localeCompare(other.name));

    for (const login of own) numbers.set(login.id, numbers.size + 1);
  }

  return numbers;
}

// The id a login the agency has just named stands under while its number is counted, which no login of the agency's
// carries.
const NEW_LOGIN = "\u0000new";

/** The number a login the agency has just named would hold in the list it joins, `owner` being the account it is
 * added to as a row's `userId` says it. Null where the name it answered numbers nothing, which leaves the name
 * standing. */
export function nextLoginNumber(logins: readonly LoginRow[], name: string, owner?: LoginRow["userId"]): number | null {
  if (namedLoginNumber(name) === null) return null;

  const joining: LoginRow = owner === undefined ? { id: NEW_LOGIN, name } : { id: NEW_LOGIN, name, userId: owner };

  return loginNumbers([...logins, joining]).get(NEW_LOGIN) ?? null;
}

/** What a screen calls a login: its number within the account that owns it, in the pack's words. A name the agency
 * made reads by the number it carries where none was counted for it, and only a name a person gave stands as it is.
 * Where the provider's name stands beside it (`withProvider` false) the number reads without the provider's name. */
export function loginText(t: Translate, name: string, number: number | null | undefined, withProvider = true): string {
  const shown = number ?? namedLoginNumber(name);

  return shown === null ? name : t(withProvider ? "supply.label.login_numbered" : "supply.label.login_numbered_short", { number: String(shown).padStart(2, "0") });
}
