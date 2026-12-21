import { actInSharedRoom, requireNamed } from "../../../../../utils/federated-acts";

// An admin dismissed.
export default defineEventHandler(async (event) => {
  const user = requireNamed(event, "user");

  return await actInSharedRoom(event, ({ client, roomId, headers }) =>
    client.DELETE("/rooms/{roomId}/federation/admins/{user}", { params: { path: { roomId, user } }, headers })
  );
});
