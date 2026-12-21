import { actInSharedRoom, requireNamed } from "../../../../../utils/federated-acts";

// An invite code taken back.
export default defineEventHandler(async (event) => {
  const tokenId = requireNamed(event, "tokenId");

  return await actInSharedRoom(event, ({ client, roomId, headers }) =>
    client.DELETE("/rooms/{roomId}/federation/invites/{tokenId}", { params: { path: { roomId, tokenId } }, headers })
  );
});
