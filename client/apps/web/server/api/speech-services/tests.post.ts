import { speechActor, speechBody, trySpeechService } from "../../utils/speech-services";

import type { SpeechServiceTested } from "#shared/speech-services";

// A registration, or one about to be, tried once; nothing is kept.
export default defineEventHandler(async (event): Promise<SpeechServiceTested> => {
  const actor = await speechActor(event);

  return await trySpeechService(actor, await speechBody(event));
});
