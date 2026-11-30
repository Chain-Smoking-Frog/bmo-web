import { noticeSettingsOf } from "../utils/notice-settings";

import type { NoticeSettingsView } from "#shared/notice-settings";

// The spans and sizes of the agency's queue notices (docs/web.md, 「System and organisation」, the providers tab), as
// the agency's own settings answer them: each figure in force.
export default defineEventHandler(async (event): Promise<NoticeSettingsView> => {
  await requireAdministrator(event);

  return noticeSettingsOf(await agencyCall(agency().GET("/settings")));
});
