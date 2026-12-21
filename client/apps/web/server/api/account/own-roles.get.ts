import { ownRoles } from "../../utils/own-roles";

import type { OwnRolesView } from "#shared/own-roles";

// The reader's roles: the supplied ones with their changes over them, and their own (docs/web.md, 「Settings」, the
// own-roles section).
export default defineEventHandler(async (event): Promise<OwnRolesView> => await ownRoles(await signedInUser(event)));
