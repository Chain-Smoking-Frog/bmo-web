import { signedInUser } from "../../utils/accounts";
import { agency, agencyCall } from "../../utils/agency";
import { supervisorOwner } from "../../utils/agent-ownership";
import { supervisorsOwnedBy } from "../../utils/axes";

import type { RoomOpenSupervisor } from "#shared/types";

// The supervisors a reader may name on a console room as they open it (docs/web.md, the room screen's section on
// opening a room and letting people in), the choice each may already make on a room: the reader's own BMO, their
// first supervisor, stands chosen; the administrator, who writes any room's supervisors, may take it away and choose
// among every supervisor the agency files under an account, and every other reader names their own BMO alone, which
// stands fixed. A reader with no BMO is offered none, and opening is refused them.
export default defineEventHandler(async (event): Promise<RoomOpenSupervisor[]> => {
  const signed = await signedInUser(event);

  if (signed.id === null) return [];

  const own = (await supervisorsOwnedBy(signed.id))[0];

  if (own === undefined) return [];
  if (!signed.administrator) return [{ name: own.name, label: own.label, chosen: true, fixed: true }];

  const page = await agencyCall(agency().GET("/supervisors"));
  const offered: RoomOpenSupervisor[] = [{ name: own.name, label: own.label, chosen: true, fixed: false }];

  for (const supervisor of page.items) {
    const name = supervisor.name.trim();

    if (name === "" || supervisorOwner(supervisor) === null || offered.some((one) => one.name === name)) continue;

    offered.push({ name, label: supervisor.label?.trim() || name, chosen: false, fixed: false });
  }

  return offered;
});
