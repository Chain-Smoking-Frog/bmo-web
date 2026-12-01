import { agency, agencyCall } from "../utils/agency";
import { agentFaces } from "../utils/agent-faces";
import { listedSupervisors } from "../utils/agent-ownership";

import type { AgentFace } from "#shared/types";

// The person number each chat agent's words stand under, by which every screen draws that agent's face (docs/web.md,
// 「Profile photos」): every signed-in login's, of the supervisors their lists hold, which are the ones their own
// account is filed as the owner of, and for the administrator of every agent.
export default defineEventHandler(async (event): Promise<AgentFace[]> => {
  const signed = await signedInUser(event);
  const faces = await agentFaces();

  if (signed.administrator) return faces;

  const held = await agencyCall(agency().GET("/supervisors")).then((answer) => answer.items, () => []);
  const listed = new Set(listedSupervisors(held, signed.id).map((supervisor) => supervisor.name));

  return faces.filter((face) => listed.has(face.name));
});
