import { addSpeechService, speechActor, speechBody } from "../../utils/speech-services";

import type { SpeechService } from "#shared/speech-services";

export default defineEventHandler(async (event): Promise<SpeechService> => {
  const actor = await speechActor(event);

  return await addSpeechService(actor, await speechBody(event));
});
