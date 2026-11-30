import { noticeSettingsOf } from "../utils/notice-settings";
import { noticeSettingNamed } from "#shared/notice-settings";
import { wording } from "#shared/wording";

import type { NoticeSettingsView } from "#shared/notice-settings";

// One of the queue notices' settings changed (the agency's `docs/api.md`, 「settings」): its field, and a number or
// null to return to its default. Which numbers it takes is the agency's to say, so any number goes to it as written,
// in a body naming that field alone, and its refusal of the field is said by the pack's sentence for a refused
// figure. The answer is every setting as the agency then holds it.
export default defineEventHandler(async (event): Promise<NoticeSettingsView> => {
  await requireAdministrator(event);

  const body = await readBody<{ field?: unknown; value?: unknown }>(event);
  const setting = noticeSettingNamed(body?.field);
  const value = body?.value;

  if (setting === undefined || (value !== null && (typeof value !== "number" || !Number.isFinite(value)))) {
    throw fail(400, wording("common.error.bad_action"));
  }

  const ask: Record<string, number | null> = { [setting.field]: value };

  return noticeSettingsOf(
    await agencyCall(agency().PATCH("/settings", { body: ask }), { fields: { [setting.field]: "agents.error.notice_setting_refused" } })
  );
});
