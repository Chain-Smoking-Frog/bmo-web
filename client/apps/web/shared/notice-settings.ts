// The spans and sizes of the agency's queue notices (docs/web.md, 「System and organisation」, the providers tab; the
// agency's `docs/api.md`, 「settings」): each by the field the agency keeps it under, the unit its figure is in, and
// the pack's keys for its label and its note. A setting of the same shape is one more entry here and its words in
// the pack. Which figures each takes, its least among them, is the agency's to say.

export const NOTICE_UNITS = {
  items: "agents.label.notice_unit_items",
  seconds: "agents.label.notice_unit_seconds",
  minutes: "agents.label.notice_unit_minutes",
  lines: "agents.label.notice_unit_lines"
} as const;

export type NoticeUnit = keyof typeof NOTICE_UNITS;

export interface NoticeSettingEntry {
  field: string;
  // The tab of the deploys-and-notices page the setting stands on.
  part: "deploy" | "job";
  unit: NoticeUnit;
  label: string;
  // The line under the name, only where the name does not already say it.
  note: string | null;
}

export const NOTICE_SETTINGS = [
  { field: "standingMostItems", part: "job", unit: "items", label: "agents.label.notice_standing_most_items", note: null },
  { field: "standingFreshSeconds", part: "job", unit: "seconds", label: "agents.label.notice_standing_fresh_seconds", note: "agents.label.notice_standing_fresh_seconds_note" },
  { field: "noticeRetellSeconds", part: "job", unit: "seconds", label: "agents.label.notice_notice_retell_seconds", note: "agents.label.notice_notice_retell_seconds_note" },
  { field: "noticeOweGraceSeconds", part: "job", unit: "seconds", label: "agents.label.notice_notice_owe_grace_seconds", note: "agents.label.notice_notice_owe_grace_seconds_note" },
  { field: "waitRetellSeconds", part: "job", unit: "seconds", label: "agents.label.notice_wait_retell_seconds", note: null },
  { field: "waitRaiseSeconds", part: "job", unit: "seconds", label: "agents.label.notice_wait_raise_seconds", note: "agents.label.notice_wait_raise_seconds_note" },
  { field: "startingSeconds", part: "job", unit: "seconds", label: "agents.label.notice_starting_seconds", note: "agents.label.notice_starting_seconds_note" },
  { field: "deployStaleMinutes", part: "deploy", unit: "minutes", label: "agents.label.notice_deploy_stale_minutes", note: "agents.label.notice_deploy_stale_minutes_note" },
  { field: "deployJournalLines", part: "deploy", unit: "lines", label: "agents.label.notice_deploy_journal_lines", note: null }
] as const satisfies readonly NoticeSettingEntry[];

export type NoticeSetting = (typeof NOTICE_SETTINGS)[number];
export type NoticeSettingField = NoticeSetting["field"];

/** Each setting's figure in force by its field, or null where the agency answers none (no limit, for a count). */
export type NoticeSettingsView = Record<NoticeSettingField, number | null>;

/** A change of one setting: its field, and a figure for the agency to take or refuse, or null for its default. */
export interface NoticeSettingAsk {
  field: NoticeSettingField;
  value: number | null;
}

export function noticeSettingNamed(field: unknown): NoticeSetting | undefined {
  return NOTICE_SETTINGS.find((setting) => setting.field === field);
}
