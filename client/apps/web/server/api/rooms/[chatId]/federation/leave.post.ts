import { actInSharedRoom } from "../../../../utils/federated-acts";

// The signed-in account leaves the room.
export default defineEventHandler(async (event) => {
  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.POST("/rooms/{roomId}/federation/leave", { params: { path: { roomId } }, body: { by }, headers })
  );
});
