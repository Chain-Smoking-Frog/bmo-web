import type { PeakHoursAsk } from "#shared/axes";
import type { HeldRestWindow, RestWindowAsk, RestWindowView } from "#shared/rest-hours";

// Windows of automatic rest hours as the settings write and show them (docs/web.md, 「Settings」, and 「System and
// organisation」, the providers tab).

export const KOREA = "Asia/Seoul";

// The ISO weekdays, Monday first, each with its word in the pack.
export const ISO_WEEKDAYS = [
  "usage.label.weekday_mon",
  "usage.label.weekday_tue",
  "usage.label.weekday_wed",
  "usage.label.weekday_thu",
  "usage.label.weekday_fri",
  "usage.label.weekday_sat",
  "usage.label.weekday_sun"
].map((label, at) => ({ day: at + 1, label }));

export interface KoreanTimes {
  days: number[];
  starts: string;
  ends: string;
  // Whether it ends on a later Korean day than it starts on.
  nextDay: boolean;
}

// The date and clock a moment reads as in a zone, the date as a count of days.
function readIn(seconds: number, timeZone: string): { day: number; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(seconds * 1000);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((one) => one.type === type)!.value;

  return { day: Date.UTC(Number(part("year")), Number(part("month")) - 1, Number(part("day"))) / 86_400_000, time: `${part("hour")}:${part("minute")}` };
}

/** A window on Korea's clock, read off its running or coming occurrence, so a zone's summer time is in it; its days
 * move with its start. None for a window already on that clock or one with no occurrence answered. */
export function koreanTimes(window: RestWindowView): KoreanTimes | null {
  if (window.timezone === KOREA || window.startsAt === null || window.endsAt === null) return null;

  const starts = readIn(window.startsAt, KOREA);
  const ends = readIn(window.endsAt, KOREA);
  const shift = starts.day - readIn(window.startsAt, window.timezone).day;

  return {
    days: window.days.map((day) => ((day - 1 + shift + 7) % 7) + 1).sort((one, other) => one - other),
    starts: starts.time,
    ends: ends.time,
    nextDay: ends.day > starts.day
  };
}

/** Whether a window's end stands on the day after its start on its own zone's clock. */
export function endsNextDay(window: PeakHoursAsk): boolean {
  return window.ends <= window.starts;
}

/** The zones a window may be written in, the one it holds among them. */
export function timeZones(held: string): string[] {
  const known = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];

  return held === "" || known.includes(held) ? known : [held, ...known];
}

// The choice standing for every provider; no provider's name holds its character.
export const EVERY_PROVIDER = "*";

export const providerSelection = (held: string[] | null): string[] => held ?? [EVERY_PROVIDER];

/** The providers a form holds after a pick: every provider and named ones each put the other away. */
export function providersPicked(held: string[] | null, picked: string[]): string[] | null {
  const named = picked.filter((one) => one !== EVERY_PROVIDER).sort();

  if (!picked.includes(EVERY_PROVIDER)) return named;

  return held === null && named.length > 0 ? named : null;
}

/** A window's form with the providers it is for, a new one opening on those chosen. It holds the fields a write
 * sends and no other. */
export function restWindowForm(window: RestWindowAsk | null, chosen: string[] | null = null): RestWindowAsk {
  const providers = window === null ? chosen : window.providers;

  const fields = window === null ? { days: [], starts: "", ends: "", timezone: "" } : { days: [...window.days], starts: window.starts, ends: window.ends, timezone: window.timezone };

  return { providers: providers === null ? null : [...providers].sort(), ...fields };
}

export function restWindowFilled(form: RestWindowAsk): boolean {
  return form.days.length > 0 && form.starts !== "" && form.ends !== "" && form.timezone !== "" && (form.providers === null || form.providers.length > 0);
}

// A window as a list shows it: a default one is read there and not written, and says whom it leaves out.
export interface RestRow extends HeldRestWindow {
  isDefault?: boolean;
  except?: string[];
}

export interface AppliedDefault extends HeldRestWindow {
  // The providers a window for every provider is not taken for.
  except: string[];
}

/** The platform's windows as they apply past the providers a person takes none of them for; one left with no
 * provider is not among them. */
export function appliedDefaults(defaults: HeldRestWindow[], withoutDefaults: string[]): AppliedDefault[] {
  return defaults.flatMap((window) => {
    if (window.providers === null) return [{ ...window, except: [...withoutDefaults] }];

    const providers = window.providers.filter((name) => !withoutDefaults.includes(name));

    return providers.length === 0 ? [] : [{ ...window, providers, except: [] }];
  });
}
