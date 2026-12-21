import { actInSharedRoom } from "../../../../../utils/federated-acts";

// An offered ownership taken up.
export default defineEventHandler(async (event) => {
  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.POST("/rooms/{roomId}/federation/ownership/accept", { params: { path: { roomId } }, body: { by }, headers })
  );
});
