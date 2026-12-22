import { isListed, roomNaming } from "../../../utils/archive";
import { receiverRoute } from "../../../utils/receiver";
import { privacyIn } from "../../../utils/room-privacy";
import { changeJudge, requireReadableRoom } from "../../../utils/room-reach";

import type { ReceiverRoom } from "../../../utils/receiver";
import type { RoomHead } from "#shared/types";

// One room's name, the agent it stands as and whether the reader may change it (docs/web.md, 「Room screen」), judged
// and read of this room alone, so its screen waits for no read of the room list.
export default defineEventHandler(async (event): Promise<RoomHead> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const room = await receiverRoute<ReceiverRoom>(`/rooms/${chatId}`);
  const privacy = privacyIn(room);
  const [signed, named] = await Promise.all([signedInUser(event), roomNaming(room, privacy.privateOf)]);

  return { ...named, writable: await changeJudge(signed)(chatId, privacy), listed: isListed(room), oneToOne: room.personAndSupervisor !== false, ...(room.federated === true ? { federated: true } : {}), ...(room.holder ? { heldByUnit: true } : {}) };
});
