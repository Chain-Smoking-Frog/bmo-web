import { actInSharedRoom } from "../../../../utils/federated-acts";

// A vote in an open succession.
export default defineEventHandler(async (event) => {
  const asked = await readBody<{ candidate?: unknown }>(event);

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.POST("/rooms/{roomId}/federation/votes", { params: { path: { roomId } }, body: { candidate: asked.candidate, by }, headers })
  );
});
