// Automatic rest hours, the platform's and those a person keeps for their own agents (the agency's
// `docs/peak-hours.md`).

import type { PeakHoursAsk } from "./axes";

// One window as the agency answers it, with the occurrence running or to come in epoch seconds.
export interface RestWindowView extends PeakHoursAsk {
  startsAt: number | null;
  endsAt: number | null;
}

// The providers a window is for, null for every provider, one added later included.
export interface RestWindowAsk extends PeakHoursAsk {
  providers: string[] | null;
}

export interface HeldRestWindow extends RestWindowView {
  id: number;
  providers: string[] | null;
}

export interface RestProviderView {
  name: string;
  label: string;
}

// A person's own windows, which add to the platform's, but for the providers they take none of those for.
export interface OwnRestView {
  windows: HeldRestWindow[];
  defaults: HeldRestWindow[];
  withoutDefaults: string[];
  providers: RestProviderView[];
}
