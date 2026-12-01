import { RECORD_ROAD } from "#shared/roads";

import { ownServices } from "../../../utils/messenger-keeping";

import type { MessengerKeeping } from "#shared/types";

// Whether the rooms the reader's own messenger account reads on each chat service, of those that stand on no list,
// are kept: their own choice, else the service's, for each service they set an account on, the administrator as
// anyone (docs/web.md, 「Settings」, the messengers section; the receiver's `docs/receiver.md`, 「Keeping a room never
// added」). A login with no user of the account service, and a reader who set no account, are answered none.
export default defineEventHandler(async (event): Promise<MessengerKeeping[]> => {
  const signed = await signedInUser(event);

  if (signed.id === null) return [];

  const account = signed.id;
  const own = await ownServices(account, signed);

  if (own.size === 0) return [];

  const asking = receiver();
  const listed = await receiverCall(asking.GET("/providers"));
  const services = listed.items.filter((provider) => provider.key !== RECORD_ROAD && own.has(provider.key));

  return await Promise.all(
    services.map(async (provider) => {
      const { keep } = await receiverCall(asking.GET("/providers/{key}/keeping", { params: { path: { key: provider.key }, query: { account } } }));

      return { service: provider.key, label: chatRoadName(provider.key), keep, listsRooms: provider.listsRooms };
    })
  );
});
