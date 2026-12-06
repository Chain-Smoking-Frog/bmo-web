import { COUNT_LOCALE, countText } from "./numbers";
import { tokenText } from "./usage";

import type { UsageTone } from "./usage";
import type { HeadlineWindow, UsageSource, UsageSourceMeter } from "#shared/types";

// A person's own usage sources as the popover reads them (docs/web.md, 「Usage in the title bar」): each meter the
// share it has left of its limit, its figures in the unit the source names, and when it resets.

/** The share of its limit a meter has left, in percent, or none where it states no limit. */
export function sourceMeterPercent(meter: UsageSourceMeter): number | null {
  if (meter.limit === null || meter.limit <= 0 || meter.remaining === null) return null;

  return Math.min(100, Math.max(0, (meter.remaining / meter.limit) * 100));
}

/** How loudly a meter reads, on the same steps the accounts' windows read on. */
export function sourceMeterTone(meter: UsageSourceMeter): UsageTone {
  const percent = sourceMeterPercent(meter);

  if (percent === null) return "muted";
  if (percent <= 10) return "error";

  return percent <= 40 ? "warning" : "muted";
}

/** The loudest of every meter the sources that are on state, for the mark that stands for them all. */
export function sourcesLoudest(sources: readonly UsageSource[]): UsageTone {
  const tones = sources.filter((source) => source.enabled).flatMap((source) => source.meters.map(sourceMeterTone));

  if (tones.includes("error")) return "error";

  return tones.includes("warning") ? "warning" : "muted";
}

/** A figure as the meters state it: a short count from a thousand up, two decimals at most below it. */
export function amountText(value: number): string {
  if (value >= 1000) return tokenText(Math.round(value));

  return Number.isInteger(value) ? countText(value) : value.toLocaleString(COUNT_LOCALE, { maximumFractionDigits: 2 });
}

/** A figure with the unit the source names after it, where it names one. */
export function amountWithUnit(value: number, unit: string | null): string {
  return unit === null ? amountText(value) : `${amountText(value)} ${unit}`;
}

/** A meter's moment of reset as a window, for the reset helpers the accounts' windows read through. */
export function meterWindow(meter: UsageSourceMeter): HeadlineWindow {
  return { name: meter.name, utilization: 0, resetsAt: meter.resetsAt, durationMinutes: null, limitName: null };
}
