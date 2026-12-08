import { drawnStep, WIDTH_FIELD } from "#shared/drawn-pictures";
import { wording } from "#shared/wording";

import { agentsSeenBy } from "../../utils/agent-faces";
import { agentNumbers } from "../../utils/agent-numbers";
import { agentPictures } from "../../utils/avatar-faces";
import { receiverPicture } from "../../utils/avatars";
import { drawnCopy } from "../../utils/drawn-pictures";

// One chat agent's face, the picture set for it in the console, served by the agent's name (docs/web.md, 「Profile
// photos」) to a reader who sees the agent; anyone else is answered as if it did not stand.
export default defineEventHandler(async (event) => {
  const signed = await signedInUser(event);
  const name = getRouterParam(event, "name") ?? "";

  const numbers = await agentNumbers().catch(() => []);

  if (!(await agentsSeenBy(signed, await readableRooms(event), numbers)).has(name)) {
    throw createError({ statusCode: 404, statusMessage: "Not Found" });
  }

  const kept = (await agentPictures()).get(name) ?? null;
  const picture = kept === null ? null : await receiverPicture("person", kept.id);

  if (kept === null || picture === null) {
    throw fail(404, wording("room.error.avatar_not_found"));
  }

  // A width asked for is answered with the copy cut to the circle at that step (docs/web.md, 「A picture drawn small」),
  // kept under the moment the address names, since a picture set later is another picture.
  const step = drawnStep(getQuery(event)[WIDTH_FIELD]);
  const served = step === null ? picture : await drawnCopy(`agent/${encodeURIComponent(name)}/${kept.takenAt}`, picture, step, "square");

  setResponseHeaders(event, {
    "content-type": served.type,
    "cache-control": "private, max-age=604800, immutable"
  });

  return served.bytes;
});
