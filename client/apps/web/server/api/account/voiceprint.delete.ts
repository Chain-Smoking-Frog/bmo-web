import { dropVoicePrint, printKeyOf } from "../../utils/voice";

import type { VoicePrint } from "#shared/types";

// The logged-in account's voice print deleted, at any time.
export default defineEventHandler(async (event): Promise<VoicePrint> => {
  const signed = await signedInUser(event);

  return await dropVoicePrint(printKeyOf(signed));
});
