import { actInSharedRoom } from "../../../../utils/federated-acts";

// The ownership offered to a member.
export default defineEventHandler(async (event) => {
  const asked = await readBody<{ to?: unknown }>(event);

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.POST("/rooms/{roomId}/federation/ownership", { params: { path: { roomId } }, body: { to: asked.to, by }, headers })
  );
});
