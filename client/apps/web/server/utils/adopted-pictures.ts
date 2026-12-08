import { platformAdministrator, senderLinks, setUserPicture, userPictures } from "./account-service";
import { agentFaces } from "./agent-faces";
import { avatarRows, receiverPicture } from "./avatars";
import { ownerHeaders } from "./owner-key";
import { receiverRoute } from "./receiver";

import type { KeptPicture } from "#shared/types";

// A console user's picture once set on the receiver under one of their numbers, moved to the account service, where
// the console keeps every console user's picture now (docs/web.md, 「Profile photos」): an account that may sign in,
// never a chat agent's number, whose picture set in the console stays the receiver's. An account that registered
// none takes the newest such picture of its numbers; then every such picture is let go on the receiver, so none is
// taken again after the person deletes the one registered. A receiver picture the receiver had already displaced with
// a chat service's newer one is served by no route, so it cannot be moved.

/** What one pass did: the accounts that took a picture, and the moves that failed. */
export interface Adoption {
  adopted: number;
  failed: number;
}

// The one picture an account takes: the newest of those set in the console, the lower number first where two were
// taken at one moment, so the same list always answers the same picture.
function newest(pictures: readonly KeptPicture[]): KeptPicture {
  return [...pictures].sort((one, other) => other.takenAt - one.takenAt || one.id - other.id)[0]!;
}

/** Every console user's picture still set on the receiver moved to the account service, once; a number the agency
 * names as a chat agent's is left alone besides. Throws where the receiver's list, the links or the registered
 * pictures cannot be read, so a caller tries again later. */
export async function adoptReceiverPictures(): Promise<Adoption> {
  const listed = (await avatarRows()).filter((picture) => picture.kind === "person" && picture.set);
  const tally: Adoption = { adopted: 0, failed: 0 };

  if (listed.length === 0) return tally;

  const agents = new Set((await agentFaces()).flatMap((face) => (face.personId === null ? [] : [face.personId])));
  const set = listed.filter((picture) => !agents.has(picture.id));

  if (set.length === 0) return tally;

  const [links, registered] = await Promise.all([senderLinks(set.map((picture) => picture.id)), userPictures()]);
  const has = new Set(registered.map((picture) => picture.user));
  const held = new Map<number, KeptPicture[]>();

  for (const link of links) {
    const account = Number(link.user);
    const picture = set.find((one) => one.id === link.sender);

    if (link.signsIn && Number.isSafeInteger(account) && picture !== undefined) held.set(account, [...(held.get(account) ?? []), picture]);
  }

  for (const [account, pictures] of held) {
    try {
      if (!has.has(account)) {
        const chosen = newest(pictures);
        const bytes = await receiverPicture("person", chosen.id);

        if (bytes === null) throw new Error(`the receiver serves no picture under ${chosen.id}`);

        await setUserPicture(account, bytes, { key: String(account) });
        tally.adopted += 1;
      }

      const administrator = await platformAdministrator(account).catch(() => false);
      const headers = ownerHeaders({ name: `u${account}`, id: account, administrator });

      for (const picture of pictures) {
        await receiverRoute(`/avatars/person/${picture.id}`, { method: "DELETE", headers }).catch((error: unknown) => {
          if ((error as { statusCode?: number }).statusCode !== 404) throw error;
        });
      }
    } catch (error) {
      console.error(`account ${account}: its picture on the receiver could not be moved: ${String(error)}`);
      tally.failed += 1;
    }
  }

  return tally;
}
