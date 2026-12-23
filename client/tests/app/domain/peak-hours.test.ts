import { describe, expect, test } from "bun:test";

import { appliedDefaults, endsNextDay, EVERY_PROVIDER, koreanTimes, providersPicked, restWindowFilled, restWindowForm, timeZones } from "../../../apps/web/app/domain/peak-hours";

import type { HeldRestWindow } from "../../../apps/web/shared/rest-hours";

// A provider's windows of peak hours as its settings write them and read them on Korea's clock.

const at = (moment: string): number => Date.parse(moment) / 1000;

function window(over: Partial<HeldRestWindow>): HeldRestWindow {
  return { id: 1, providers: null, days: [1, 2, 7], starts: "09:00", ends: "11:00", timezone: "America/Los_Angeles", startsAt: null, endsAt: null, ...over };
}

describe("a window on Korea's clock", () => {
  test("follows the zone's summer time and moves its days with its start", () => {
    // Monday 09:00 in Los Angeles is Tuesday in Korea, an hour earlier in summer than in winter.
    expect(koreanTimes(window({ startsAt: at("2026-07-06T16:00:00Z"), endsAt: at("2026-07-06T18:00:00Z") }))).toEqual({ days: [1, 2, 3], starts: "01:00", ends: "03:00", nextDay: false });
    expect(koreanTimes(window({ startsAt: at("2026-12-07T17:00:00Z"), endsAt: at("2026-12-07T19:00:00Z") }))).toEqual({ days: [1, 2, 3], starts: "02:00", ends: "04:00", nextDay: false });
  });

  test("moves its days back where the zone is ahead, and says an end past midnight", () => {
    // Monday 01:00 to 03:00 in Auckland is Sunday 21:00 to 23:00 in Korea; 23:00 to 01:00 UTC ends on the same Korean day.
    expect(koreanTimes(window({ days: [1], timezone: "Pacific/Auckland", startsAt: at("2026-12-06T12:00:00Z"), endsAt: at("2026-12-06T14:00:00Z") }))).toEqual({ days: [7], starts: "21:00", ends: "23:00", nextDay: false });
    expect(koreanTimes(window({ days: [1], timezone: "UTC", startsAt: at("2026-12-07T13:00:00Z"), endsAt: at("2026-12-07T16:00:00Z") }))).toEqual({ days: [1], starts: "22:00", ends: "01:00", nextDay: true });
  });

  test("is not said for a window on that clock already, or one with no occurrence answered", () => {
    expect(koreanTimes(window({ timezone: "Asia/Seoul", startsAt: at("2026-12-07T00:00:00Z"), endsAt: at("2026-12-07T01:00:00Z") }))).toBeNull();
    expect(koreanTimes(window({}))).toBeNull();
  });
});

describe("a window's form", () => {
  test("opens blank or as the window stands, and is filled once every field is", () => {
    expect(restWindowFilled(restWindowForm(null))).toBe(false);
    expect(restWindowForm(window({}))).toEqual({ providers: null, days: [1, 2, 7], starts: "09:00", ends: "11:00", timezone: "America/Los_Angeles" });
    expect(restWindowFilled(restWindowForm(window({})))).toBe(true);
  });

  test("ends on the next day where the end is not later than the start", () => {
    expect(endsNextDay(window({ starts: "22:00", ends: "02:00" }))).toBe(true);
    expect(endsNextDay(window({ starts: "09:00", ends: "09:00" }))).toBe(true);
    expect(endsNextDay(window({}))).toBe(false);
  });

  test("offers UTC and the zone it holds beside the zones the runtime knows", () => {
    expect(timeZones("")).toContain("UTC");
    expect(timeZones("Etc/GMT+9")).toContain("Etc/GMT+9");
  });
});

describe("the providers a window is for", () => {
  test("are every provider or named ones, each putting the other away, none chosen never every", () => {
    expect(providersPicked(["provider-a"], ["provider-a", EVERY_PROVIDER])).toBeNull();
    expect(providersPicked(null, [EVERY_PROVIDER, "provider-a"])).toEqual(["provider-a"]);
    expect(providersPicked(null, [EVERY_PROVIDER])).toBeNull();
    expect(providersPicked(null, [])).toEqual([]);
    // Held in one order, so a provider unpicked and picked again is no change.
    expect(providersPicked(["provider-b"], ["provider-b", "provider-a"])).toEqual(["provider-a", "provider-b"]);
    expect(providersPicked(["provider-a"], [])).toEqual([]);
  });

  test("open a new form on those chosen, which is unfilled with none", () => {
    const held = { days: [1], starts: "09:00", ends: "11:00", timezone: "UTC" };

    expect(restWindowForm(null, ["provider-a"]).providers).toEqual(["provider-a"]);
    expect(restWindowForm(null).providers).toBeNull();
    expect(restWindowFilled(restWindowForm({ ...held, providers: null }))).toBe(true);
    expect(restWindowFilled(restWindowForm({ ...held, providers: [] }))).toBe(false);
  });

  test("of the platform's windows leave out those a person takes none for", () => {
    const held = (id: number, providers: string[] | null) => window({ id, providers });

    expect(appliedDefaults([held(1, null), held(2, ["provider-a", "provider-b"]), held(3, ["provider-a"])], ["provider-a"])).toEqual([
      { ...held(1, null), except: ["provider-a"] },
      { ...held(2, ["provider-b"]), except: [] }
    ]);
  });
});
