import { requireOwnSupervisor } from "../../../utils/agent-reach";
import { speechServices, talkAccount } from "../../../utils/speech-services";

import type { SpeechService } from "#shared/speech-services";

// The services a supervisor's live talk may be set to: those its owner may use, whoever reads them.
export default defineEventHandler(async (event): Promise<SpeechService[]> => {
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  return await speechServices(String(await talkAccount(event, name)));
});
