import { actInSharedRoom } from "../../../../utils/federated-acts";

// A shared room's settings changed, only the fields named.
export default defineEventHandler(async (event) => {
  const asked = await readBody<Record<string, unknown>>(event);

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.PUT("/rooms/{roomId}/federation/settings", { params: { path: { roomId } }, body: { ...asked, by }, headers })
  );
});
