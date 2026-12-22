import { changeSpeechService, serviceId, speechActor, speechBody } from "../../utils/speech-services";

import type { SpeechService } from "#shared/speech-services";

export default defineEventHandler(async (event): Promise<SpeechService> => {
  const actor = await speechActor(event);

  return await changeSpeechService(actor, serviceId(event), await speechBody(event));
});
