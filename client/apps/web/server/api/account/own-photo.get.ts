import { ownPhotoShown } from "../../utils/own-photo";

// Whether the logged-in account shows its own photo beside its own messages.
export default defineEventHandler(async (event): Promise<{ shown: boolean }> => {
  const signed = await signedInUser(event);

  return { shown: await ownPhotoShown(signed.name) };
});
