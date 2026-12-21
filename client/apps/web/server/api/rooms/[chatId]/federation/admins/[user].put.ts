import { actInSharedRoom, requireNamed } from "../../../../../utils/federated-acts";

// A member appointed an admin.
export default defineEventHandler(async (event) => {
  const user = requireNamed(event, "user");

  return await actInSharedRoom(event, ({ client, roomId, by, headers }) =>
    client.PUT("/rooms/{roomId}/federation/admins/{user}", { params: { path: { roomId, user } }, body: { by }, headers })
  );
});
