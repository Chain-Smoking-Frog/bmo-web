import { signedInUser } from "../../utils/accounts";
import { companyMembers, searchPeople } from "../../utils/account-service";
import { ownerKeyOf, ownerRoleOf } from "../../utils/owner-key";
import { withFaces } from "../../utils/people-faces";

import type { PersonView } from "#shared/people";

// The people a reader may let into a console room as they open it (docs/web.md, the room screen's section on opening
// a room and letting people in): the room stands in the opener's company, so it is the people of the reader's own
// company the directory answers, the whole of it with no words and searched with words, each with their unit and the
// picture their account wears. The opener, the room's first member, is left out. A login with no user of the model
// lets nobody in and reads nobody.
export default defineEventHandler(async (event): Promise<PersonView[]> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);

  if (key === null) return [];

  const caller = { key, role: ownerRoleOf(signed) };
  const asked = getQuery(event).q;
  const words = typeof asked === "string" ? asked.trim() : "";
  const people =
    words === ""
      ? (await companyMembers(null, caller)).map((member) => ({ user: member.user, name: member.name, organization: member.organization, jobTitle: "" }))
      : await searchPeople(words, null, caller);

  return await withFaces(people.filter((person) => person.user !== key));
});
