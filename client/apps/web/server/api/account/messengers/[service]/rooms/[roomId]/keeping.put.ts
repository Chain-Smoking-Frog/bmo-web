import { wording } from "#shared/wording";

// Sets one room's keeping choice over its chat service's, or takes it away with null, for the administrator alone
// (the receiver's `docs/receiver.md`, 「Keeping a room never added」).
export default defineEventHandler(async (event): Promise<{ keep: boolean | null }> => {
  await requireAdministrator(event);

  const roomId = Number(getRouterParam(event, "roomId"));
  const body: unknown = await readBody(event);
  const keep: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "keep") : undefined;

  if (!Number.isSafeInteger(roomId) || !(keep === null || typeof keep === "boolean")) throw fail(400, wording("messengers.error.keeping_failed"));

  return await receiverCall(receiver().PUT("/rooms/{roomId}/keeping", { params: { path: { roomId } }, body: { keep } }));
});
