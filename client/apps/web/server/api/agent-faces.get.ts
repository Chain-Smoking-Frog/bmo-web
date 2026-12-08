import { agentFacesFor } from "../utils/agent-faces";

import type { AgentFace } from "#shared/types";

// Each chat agent's face by its name, of the agents the reader sees (docs/web.md, 「Profile photos」).
export default defineEventHandler(async (event): Promise<AgentFace[]> => await agentFacesFor(await signedInUser(event), await readableRooms(event)));
