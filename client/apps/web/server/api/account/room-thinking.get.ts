import { roomThinkingShown } from "../../utils/room-thinking";

// Whether the logged-in account sees the thinking line on a room's screen.
export default defineEventHandler(async (event): Promise<{ shown: boolean }> => {
  const signed = await signedInUser(event);

  return { shown: await roomThinkingShown(signed.name) };
});
