import { messengersOf } from "../../utils/account-service";
import { callerOf } from "../../utils/organization";

import type { MessengersView } from "../../utils/account-service";

// The signed-in person's messenger accounts, each chat service with whether their organisation lets them use it, and
// the nodes an account read through a node may connect from (docs/web.md, 「Settings」, the messengers section).
export default defineEventHandler(async (event): Promise<MessengersView> => {
  const signed = await signedInUser(event);

  if (signed.id === null) return { items: [], nodes: [] };

  return messengersOf(signed.id, callerOf(signed));
});
