import { actInSharedRoom, requireNamed } from "../../../../../utils/federated-acts";

// The permissions a member holds from now on.
export default defineEventHandler(async (event) => {
  const asked = await readBody<{ permissions?: unknown }>(event);

  const user = requireNamed(event, "user");

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.PUT("/rooms/{roomId}/federation/grants/{user}", { params: { path: { roomId, user } }, body: { permissions: asked.permissions, by }, headers })
  );
});
