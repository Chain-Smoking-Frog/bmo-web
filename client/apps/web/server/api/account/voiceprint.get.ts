import { printKeyOf, readVoicePrint } from "../../utils/voice";

import type { VoicePrint } from "#shared/types";

// Whether the logged-in account has registered its voice, and when it consented (docs/web.md, 「Settings」, the voice
// section). The print itself is never answered.
export default defineEventHandler(async (event): Promise<VoicePrint> => {
  const signed = await signedInUser(event);

  return await readVoicePrint(printKeyOf(signed));
});
