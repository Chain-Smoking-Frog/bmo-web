import { inviteConnection } from "../../../utils/account-service";
import { inviteFailure } from "../../../utils/invites";

import type { Accepted } from "@web/server-client";

// The connection of the account an invitation made, while it waits for its machine, as its acceptance answered it,
// read with no sign-in, so a person who left the join page before connecting carries on (docs/web.md, 「The join
// page」).
export default defineEventHandler(async (event): Promise<Accepted> => {
  try {
    return await inviteConnection(String(getRouterParam(event, "token") ?? ""));
  } catch (error) {
    throw inviteFailure(error);
  }
});
