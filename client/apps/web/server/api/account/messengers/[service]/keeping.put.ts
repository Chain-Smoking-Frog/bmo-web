import { wording } from "#shared/wording";

// Sets whether a chat service's rooms that stand on no list are kept, for the administrator alone (the receiver's
// `docs/receiver.md`, 「Keeping a room never added」).
export default defineEventHandler(async (event): Promise<{ keep: boolean }> => {
  await requireAdministrator(event);

  const key = getRouterParam(event, "service") ?? "";
  const body: unknown = await readBody(event);
  const keep: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "keep") : undefined;

  if (key === "" || typeof keep !== "boolean") throw fail(400, wording("messengers.error.keeping_failed"));

  return await receiverCall(receiver().PUT("/providers/{key}/keeping", { params: { path: { key } }, body: { keep } }));
});
