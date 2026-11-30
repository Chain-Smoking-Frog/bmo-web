import { NOTICE_SETTINGS } from "#shared/notice-settings";

import type { NoticeSettingsView } from "#shared/notice-settings";

// The queue notices' settings as the agency's `GET /settings` answers them (its `docs/api.md`, 「settings」). The
// published agency client names none of their fields, so each is read off the answer by its field: the figure in
// force, or null where the answer carries no positive whole number.
export function noticeSettingsOf(settings: object): NoticeSettingsView {
  return Object.fromEntries(
    NOTICE_SETTINGS.map(({ field }) => {
      const held: unknown = Reflect.get(settings, field);

      return [field, typeof held === "number" && Number.isSafeInteger(held) && held > 0 ? held : null];
    })
  ) as NoticeSettingsView;
}
