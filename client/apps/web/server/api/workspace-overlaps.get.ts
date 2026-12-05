import type { WorkspaceOverlaps } from "#shared/workspace";

// The files items at work change alike, for the TODO board's conflict mark (docs/web.md, 「An item's workspace」).
export default defineEventHandler(async (event): Promise<WorkspaceOverlaps> => {
  await requireUserSession(event);

  return await agencyRoute<WorkspaceOverlaps>("GET", "/workspace-overlaps", undefined, {}, event);
});
