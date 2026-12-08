import type { ControlStatus } from "#shared/types";

// Whether the receiver answers, and which room is the signed-in person's own private room, found as anyone's is (the
// receiver's `docs/api.md`, 「The owner」): a screen that knows the rooms are there knows whose room it is standing in
// as well.
export default defineEventHandler(async (event): Promise<ControlStatus> => {
  const signed = await signedInUser(event);

  try {
    const health = await receiverCall(receiver().GET("/health"));
    const own = await ownRoom(signed.id).catch(() => null);

    return { reachable: health.ready === true, ownerChatId: own };
  } catch {
    return { reachable: false, ownerChatId: null };
  }
});
