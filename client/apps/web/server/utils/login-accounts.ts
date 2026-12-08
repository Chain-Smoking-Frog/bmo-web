import { listUsers, platformAdministrator } from "./account-service";

import type { SignedIn } from "./accounts";

// The account behind each login a device is kept by (docs/web.md, 「Notifications」): a device is kept by the login it
// was subscribed under, so whose devices a notice rings is read login by login as the account service names every
// user, by login and id, and each account's standing as the account service's relation check answers it for that
// account: `admin` on `platform:root`. What the service answered is held for `holdMs`; a login a held answer does not
// name has the service asked again before it is judged, since an account made after that answer would otherwise be
// taken for another. A login the service's fresh answer does not name is a console login standing before the account
// model, which names no user and is no administrator. An account whose check could not be asked is no administrator
// either, until the service answers again.

export interface LoginAccountsDeps {
  // Every user the account service names, by login and id.
  users: () => Promise<readonly { user: string; name: string }[]>;
  // Whether a user holds `admin` on `platform:root`.
  administers: (user: number) => Promise<boolean>;
  now: () => number;
  holdMs: number;
}

export class LoginAccounts {
  private users: { at: number; read: Promise<Map<string, number>> } | null = null;
  private readonly standings = new Map<number, { at: number; read: Promise<boolean> }>();

  constructor(private readonly deps: LoginAccountsDeps) {}

  /** The account a login signs in as. */
  async of(login: string, now: number = this.deps.now()): Promise<SignedIn> {
    const held = this.users !== null && now - this.users.at < this.deps.holdMs;
    const found = (await this.read(now, !held)).get(login) ?? (held ? (await this.read(now, true)).get(login) : undefined);

    if (found === undefined) return { name: login, id: null, administrator: false };

    return { name: login, id: found, administrator: await this.standing(found, now) };
  }

  // The users as the service answered them: the answer held, or a new one where `again` asks for it.
  private async read(now: number, again: boolean): Promise<Map<string, number>> {
    let asked = this.users;

    if (again || asked === null) {
      const read = this.deps.users().then((users) => new Map(users.map((one) => [one.name, Number(one.user)])));
      const made = { at: now, read };

      asked = made;
      this.users = made;
      // A read that failed is not kept, so the next notice asks again.
      read.catch(() => {
        if (this.users === made) this.users = null;
      });
    }

    return await asked.read;
  }

  // A user's standing as the relation check answered it, held for `holdMs`; a check that failed is not kept and reads
  // as no standing.
  private async standing(user: number, now: number): Promise<boolean> {
    let held = this.standings.get(user);

    if (held === undefined || now - held.at >= this.deps.holdMs) {
      const made = { at: now, read: this.deps.administers(user) };

      held = made;
      this.standings.set(user, made);
      made.read.catch(() => {
        if (this.standings.get(user) === made) this.standings.delete(user);
      });
    }

    // A check that could not be asked holds no administrator's standing: the relation store is the only place it
    // stands, so its silence fails closed.
    return await held.read.catch(() => false);
  }
}

/** Every user, read by the console's own call on its own token, naming no user: no account's standing stands behind
 * it, and the account service answers a keyless call the account model alone. */
export async function usersForRinging(): Promise<readonly { user: string; name: string }[]> {
  return await listUsers({ key: "" });
}

/** Whether the account a notice is for is a platform administrator, asked of the relation check for that account. */
export async function administersForRinging(user: number): Promise<boolean> {
  return await platformAdministrator(user);
}
