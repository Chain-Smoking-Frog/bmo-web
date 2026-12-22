import { wording } from "#shared/wording";

import { fail } from "../../utils/fail";
import { speechActor, speechServices } from "../../utils/speech-services";

import type { SpeechService } from "#shared/speech-services";

// The registrations of the scope asked, narrowed to a kind where one is named: `me` lists the person's own and the
// platform's they may use.
export default defineEventHandler(async (event): Promise<SpeechService[]> => {
  const actor = await speechActor(event);
  const { kind } = getQuery(event);

  if (kind !== undefined && kind !== "hearing" && kind !== "speech") throw fail(400, wording("common.error.bad_action"));

  return await speechServices(actor.owner, kind);
});
