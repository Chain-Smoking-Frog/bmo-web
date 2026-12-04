import { personOf, senderLinks, usersSenders } from "./account-service";
import { avatarFaces } from "./avatar-faces";
import { ownerKeyOf, ownerRoleOf } from "./owner-key";

import type { SignedIn } from "./accounts";
import type { PersonView } from "#shared/people";

// The faces of the people a picker offers (docs/web.md, 「Profile photos」): each account wears the picture kept under
// the first of its numbers that keeps one, the photo it set in the console standing under every number alike. A
// person the reader's directory holds is one the reader may already find and see by name and unit, so their face is
// theirs to see too, wherever no room is shared yet.

/** The picture address each account wears, by its key; an account with no picture, or a service that cannot answer,
 * is absent, so its row stands as its letter. */
export async function accountFaces(accounts: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const keys = [...new Set(accounts)].map(Number).filter((one) => Number.isSafeInteger(one));

  if (keys.length === 0) return new Map();

  const [held, refs] = await Promise.all([usersSenders(keys).catch(() => []), avatarFaces(new Set()).catch(() => [])]);
  const byPerson = new Map(refs.filter((ref) => ref.kind === "person").map((ref) => [ref.id, ref.url]));
  const faces = new Map<string, string>();

  for (const holder of held) {
    const url = holder.senders.map((sender) => byPerson.get(sender)).find((one) => one !== undefined);

    if (url !== undefined) faces.set(String(holder.user), url);
  }

  return faces;
}

/** The people asked, each with the picture their account wears where it wears one. */
export async function withFaces(people: readonly PersonView[]): Promise<PersonView[]> {
  const faces = await accountFaces(people.map((person) => person.user));

  return people.map((person) => ({ ...person, picture: faces.get(person.user) ?? null }));
}

/** Whether the person behind a number is an account the signed-in reader's directory holds; not where either service
 * cannot say, so no picture is shown on a guess. */
export async function inDirectoryOf(signed: SignedIn, person: number): Promise<boolean> {
  const key = ownerKeyOf(signed);

  if (key === null) return false;

  const [link] = await senderLinks([person]).catch(() => []);

  if (link === undefined) return false;

  return (await personOf(String(link.user), { key, role: ownerRoleOf(signed) }).catch(() => null)) !== null;
}
