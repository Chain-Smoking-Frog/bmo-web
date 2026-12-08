import { agency, agencyCall } from "../utils/agency";
import { agentFaces } from "../utils/agent-faces";
import { listedSupervisors, supervisorOwner } from "../utils/agent-ownership";

import type { AgentFace } from "#shared/types";

// The person number each chat agent's words stand under, by which every screen draws that agent's face (docs/web.md,
// 「Profile photos」): every signed-in login's, of the supervisors their lists hold, which are the ones their own
// account is filed as the owner of, and for the administrator of every supervisor filed under an account. One filed
// under none is nobody's, and its face is nobody's to read.
export default defineEventHandler(async (event): Promise<AgentFace[]> => {
  const signed = await signedInUser(event);
  const faces = await agentFaces();
  const held = await agencyCall(agency().GET("/supervisors")).then((answer) => answer.items, () => []);
  const read = signed.administrator ? held.filter((supervisor) => supervisorOwner(supervisor) !== null) : listedSupervisors(held, signed.id);
  const listed = new Set(read.map((supervisor) => supervisor.name));

  return faces.filter((face) => listed.has(face.name));
});
