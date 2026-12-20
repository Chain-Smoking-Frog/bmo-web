import { VOICE_CONSENT_VERSION } from "#shared/voiceprint";
import { wording } from "#shared/wording";

import { printKeyOf, saveVoicePrint } from "../../utils/voice";

import type { VoicePrint } from "#shared/types";

// The most bytes a registration's recording holds: the engine's own bound for a print's sound.
const MOST_BYTES = 4 * 1024 * 1024;

// The logged-in account's voice registered from a 16 kHz mono WAV, only under the consent text it was shown: the
// query's `consent` must name the console's current version. The print is kept under the account's own number.
export default defineEventHandler(async (event): Promise<VoicePrint> => {
  const signed = await signedInUser(event);
  const key = printKeyOf(signed);
  const consent = getQuery(event).consent;

  if (consent !== VOICE_CONSENT_VERSION) throw fail(400, wording("voiceprint.error.no_consent"));

  const wav = await readRawBody(event, false);

  if (wav === undefined || wav.length === 0 || wav.length > MOST_BYTES) throw fail(400, wording("voiceprint.error.bad_recording"));

  return await saveVoicePrint(key, new Uint8Array(wav), consent);
});
