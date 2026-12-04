import { signedInUser } from "../../utils/accounts";
import { companyMembers } from "../../utils/account-service";
import { ownerKeyOf, ownerRoleOf } from "../../utils/owner-key";
import { accountFaces } from "../../utils/people-faces";

import type { PersonMark } from "#shared/people";

// What a picker shows beside a person it knows by account (docs/web.md, the room screen's section on opening a room
// and letting people in): every person of the reader's own company, each with the name of their unit and the picture
// their account wears, so a list of accounts that carries neither draws each row as a room's picker does. A person
// outside the reader's company is not answered and stands as their letter. A login with no user of the model reads
// nobody.
export default defineEventHandler(async (event): Promise<PersonMark[]> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);

  if (key === null) return [];

  const members = await companyMembers(null, { key, role: ownerRoleOf(signed) });
  const faces = await accountFaces(members.map((member) => member.user));

  return members.map((member) => ({ user: member.user, organization: member.organization, picture: faces.get(member.user) ?? null }));
});
