import { RECORD_ROAD } from "#shared/roads";

import type { MessengerKeeping } from "#shared/types";

// Whether each chat service's rooms that stand on no list are kept, for the administrator, whose accounts the chat
// services the receiver carries read (docs/web.md, 「Settings」, the messengers section; the receiver's
// `docs/receiver.md`, 「Keeping a room never added」). Anyone else is answered none, so the section shows them nothing.
export default defineEventHandler(async (event): Promise<MessengerKeeping[]> => {
  const signed = await signedInUser(event);

  if (!signed.administrator) return [];

  const asking = receiver();
  const listed = await receiverCall(asking.GET("/providers"));
  const services = listed.items.filter((provider) => provider.key !== RECORD_ROAD);

  return await Promise.all(
    services.map(async (provider) => {
      const { keep } = await receiverCall(asking.GET("/providers/{key}/keeping", { params: { path: { key: provider.key } } }));

      return { service: provider.key, label: chatRoadName(provider.key), keep, listsRooms: provider.listsRooms };
    })
  );
});
