import type { RestView } from "#shared/rest";

// Whether the deployment rests now, until when and of what kind, with the agents of the reader's lists its rest closes
// (docs/web.md, 「System and organisation」, the operations page): read by every tab that shows the rest, on its own
// clock.
export default defineEventHandler(async (event): Promise<RestView> => {
  await requireUserSession(event);

  return await readRest(event);
});
