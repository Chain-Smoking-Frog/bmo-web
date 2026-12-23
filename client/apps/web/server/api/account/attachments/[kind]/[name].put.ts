import { wording } from "#shared/wording";

import { HOLDER_KINDS, writeAttachments } from "../../../../utils/attachments";
import { fail } from "../../../../utils/fail";

import type { AttachmentHolder } from "#shared/attachments";

// What one of the signed-in reader's agents is given, its skills and its MCP items, and the built-ins it uses where the
// write sets them, written whole, answered with the agent as it then stands (docs/web.md, 「System and organisation」, the agents tab at the reader's own node).
export default defineEventHandler(async (event): Promise<AttachmentHolder> => {
  const kind = getRouterParam(event, "kind");
  const name = getRouterParam(event, "name");
  const body = (await readBody<{ skills?: unknown; mcp?: unknown; builtIn?: { skills?: unknown; mcp?: unknown } }>(event)) ?? {};
  const listed = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === "string");

  if (!(HOLDER_KINDS as readonly unknown[]).includes(kind) || name === undefined || name === "") throw fail(404, wording("attachments.error.not_found"));
  if (!listed(body.skills) || !listed(body.mcp)) throw fail(400, wording("common.error.bad_action"));
  const sets = body.builtIn;

  if (sets !== undefined && (!listed(sets?.skills) || !listed(sets?.mcp))) throw fail(400, wording("common.error.bad_action"));

  const builtIn = sets === undefined ? {} : { builtIn: { skills: sets.skills as string[], mcp: sets.mcp as string[] } };

  return await writeAttachments(await signedInUser(event), kind as (typeof HOLDER_KINDS)[number], decodeURIComponent(name), { skills: body.skills, mcp: body.mcp, ...builtIn });
});
