import { accountVoices, voiceAccountOf } from "../../utils/receiver";

import type { VoicePrint } from "#shared/types";

// The voices saved for the logged-in account (docs/web.md, 「Settings」, the voice section). No print is answered.
export default defineEventHandler(async (event): Promise<VoicePrint[]> => {
  const signed = await signedInUser(event);

  return await accountVoices(voiceAccountOf(signed));
});
