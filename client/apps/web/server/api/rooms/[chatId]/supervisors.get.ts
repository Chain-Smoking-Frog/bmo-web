import { roomSupervisors } from "../../../utils/room-supervisors";

import type { RoomSupervisorsView } from "#shared/types";

// The supervisors a room names and the ones it may still be told to call, for the administrator alone (docs/web.md,
// the room screen's members tab): who answers the room, and why one whose own account is not in it cannot answer in
// the owner's account where it cannot. An empty list is the setting left unset, which hands the room to the default
// answerer. The candidates leave out the agents already standing in the room, and no one but the administrator reads
// or writes this list, so no reader is shown a room he may not change.
export default defineEventHandler(async (event): Promise<RoomSupervisorsView> => {
  const signed = await requireAdministrator(event);

  return await roomSupervisors(signed, requireChatId(event));
});
