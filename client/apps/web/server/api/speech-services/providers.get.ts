import { speechProviders } from "../../utils/speech-services";

import type { SpeechProvider } from "#shared/speech-services";

export default defineEventHandler(async (event): Promise<SpeechProvider[]> => {
  await requireUserSession(event);

  return await speechProviders();
});
