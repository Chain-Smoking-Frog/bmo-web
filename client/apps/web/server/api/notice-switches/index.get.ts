import type { NoticeSwitchesView } from "#shared/rest";

// The signed-in administrator's account's notice switches (docs/web.md, 「System and organisation」, the providers tab; the receiver's
// `docs/api.md`, 「Notices」): the platform administrator's alone.
export default defineEventHandler(async (event): Promise<NoticeSwitchesView> => {
  const signed = await requireAdministrator(event);

  return await readNoticeSwitches(signed);
});
