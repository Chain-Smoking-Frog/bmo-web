import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { NoticeSettingsView } from "../../../apps/web/shared/notice-settings";

// The queue notices' spans and sizes as the administration screen's providers tab reads and changes them (docs/web.md,
// 「System and organisation」; the agency's docs/api.md, 「settings」): read off `GET /settings` by their fields, changed one
// at a time through `PATCH /settings` with that field alone, null returning to its default, and the agency's refusal
// said by the pack's sentence for a refused figure, naming the field.

const DEFAULTS = {
  standingMostItems: null,
  standingFreshSeconds: 300,
  noticeRetellSeconds: 300,
  noticeOweGraceSeconds: 120,
  waitRetellSeconds: 900,
  waitRaiseSeconds: 3600,
  startingSeconds: 900,
  deployStaleMinutes: 360,
  deployJournalLines: 20
} satisfies NoticeSettingsView;
const LEAST: Partial<Record<keyof NoticeSettingsView, number>> = { noticeRetellSeconds: 5, noticeOweGraceSeconds: 31 };
const held: Record<string, unknown> = { researchSupervisor: "agent-a", deployFlushMinutes: 60, ...DEFAULTS };

// A figure that is no positive whole number, or one below its least, is refused as the agency refuses it, naming the field.
const agency = standIn("AGENCY", (call) => {
  if (call.path !== "/settings") return answer({ code: "not-found", error: "no route" }, 404);
  if (call.method === "PATCH") {
    for (const [field, value] of Object.entries(call.body ?? {})) {
      const least = LEAST[field as keyof NoticeSettingsView] ?? 1;

      if (value !== null && !(Number.isSafeInteger(value) && (value as number) >= least)) {
        return answer({ code: "bad-request", error: `${field} is refused`, field }, 400);
      }
      held[field] = value ?? DEFAULTS[field as keyof NoticeSettingsView];
    }
  }

  return answer(held);
});

const read = await routeOf<NoticeSettingsView>(import("../../../apps/web/server/api/notice-settings.get"));
const change = await routeOf<NoticeSettingsView>(import("../../../apps/web/server/api/notice-settings.put"));

describe("the queue notices' settings", () => {
  test("are read off the agency's settings by their fields, a field the answer lacks read as none", async () => {
    expect((await asked(read, {})).answer).toEqual(DEFAULTS);

    delete held.deployJournalLines;
    expect((await asked(read, {})).answer).toEqual({ ...DEFAULTS, deployJournalLines: null });
    held.deployJournalLines = DEFAULTS.deployJournalLines;
  });

  test("change one by its field alone, null returning to its default, answering every setting then in force", async () => {
    const set = await asked(change, { body: { field: "standingMostItems", value: 12 } });

    expect(set.answer).toEqual({ ...DEFAULTS, standingMostItems: 12 });
    expect(agency.asked.at(-1)).toMatchObject({ method: "PATCH", body: { standingMostItems: 12 } });
    expect(Object.keys(agency.asked.at(-1)?.body ?? {})).toEqual(["standingMostItems"]);

    const returned = await asked(change, { body: { field: "standingMostItems", value: null } });

    expect(returned.answer).toEqual(DEFAULTS);
    expect(agency.asked.at(-1)).toMatchObject({ method: "PATCH", body: { standingMostItems: null } });
  });

  test("refuse a field outside the list, or a value that is no number, before asking the agency", async () => {
    const before = agency.asked.length;

    for (const body of [{}, { field: "deployFlushMinutes", value: 30 }, { field: "startingSeconds" }, { field: "startingSeconds", value: "900" }]) {
      const got = await asked(change, { body });

      expect(got.status).toBe(400);
      expect(got.message).toBe(wording("common.error.bad_action"));
    }

    expect(agency.asked.length).toBe(before);
  });

  test("hand any number to the agency and say its refusal by the pack's sentence, naming the field", async () => {
    for (const value of [0, 30, 1.5]) {
      const got = await asked(change, { body: { field: "noticeOweGraceSeconds", value } });

      expect(agency.asked.at(-1)).toMatchObject({ method: "PATCH", body: { noticeOweGraceSeconds: value } });
      expect(got.status).toBe(400);
      expect(got.message).toBe(wording("agents.error.notice_setting_refused"));
      expect(got.data).toEqual({ field: "noticeOweGraceSeconds" });
    }
  });
});
