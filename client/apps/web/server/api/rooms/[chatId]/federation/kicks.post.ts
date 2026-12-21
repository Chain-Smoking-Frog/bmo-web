import { actInSharedRoom } from "../../../../utils/federated-acts";

// A member put out of the room.
export default defineEventHandler(async (event) => {
  const asked = await readBody<{ user?: unknown }>(event);

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.POST("/rooms/{roomId}/federation/kicks", { params: { path: { roomId } }, body: { user: asked.user, by }, headers })
  );
});
