import { RECORD_ROAD } from "#shared/roads";

import type { RoomAddService } from "#shared/types";

// The chat services a room may be added from, for the administrator: every provider the receiver names but its own
// record, with what it declares it lists, starts and finds (the receiver's `docs/api.md`, 「Rooms」). One that lists neither rooms nor contacts still stands, so the dialog can say why
// nothing is added from it. What a service declares decides; no service is named here.
export default defineEventHandler(async (event): Promise<RoomAddService[]> => {
  await requireAdministrator(event);

  const listed = await receiverCall(receiver().GET("/providers"));

  return listed.items
    .filter((provider) => provider.key !== RECORD_ROAD)
    .map((provider) => ({
      key: provider.key,
      label: chatRoadName(provider.key),
      listsRooms: provider.listsRooms,
      listsContacts: provider.listsContacts ?? false,
      startsChats: provider.startsChats ?? false,
      startsGroups: provider.startsGroups ?? false,
      findsPeople: provider.findsPeople ?? false
    }));
});
