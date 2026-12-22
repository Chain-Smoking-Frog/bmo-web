import { personOf } from "../../utils/account-service";
import { signedInUser } from "../../utils/accounts";
import { fail } from "../../utils/fail";
import { ownerKeyOf } from "../../utils/owner-key";
import { withFaces } from "../../utils/people-faces";
import { mayTalkWith } from "../../utils/talk";
import { wording } from "#shared/wording";

import type { PersonView } from "#shared/people";

// One person of the reader's own organisation, as a person's page reads them (docs/accounts.md, 「The people
// directory」), with the picture their account wears and whether the reader may talk with them alone. The contact
// details stand only for the platform administrator and the person themselves.
export default defineEventHandler(async (event): Promise<PersonView> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);
  const user = getRouterParam(event, "user") ?? "";

  if (key === null) throw fail(404, wording("people.error.not_found"));

  const person = await personOf(user, { key });

  if (person === null) throw fail(404, wording("people.error.not_found"));

  const [[faced], talk] = await Promise.all([withFaces([person]), mayTalkWith(signed.id, person.user, key).catch(() => false)]);

  return { ...faced!, talk };
});
