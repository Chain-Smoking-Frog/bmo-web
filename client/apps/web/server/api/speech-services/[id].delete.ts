import { dropSpeechService, serviceId, speechActor } from "../../utils/speech-services";

export default defineEventHandler(async (event): Promise<{ deleted: true }> => {
  const actor = await speechActor(event);

  await dropSpeechService(actor, serviceId(event));

  return { deleted: true };
});
