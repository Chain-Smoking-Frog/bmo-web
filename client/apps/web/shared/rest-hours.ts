// The automatic rest hours a person keeps for their own agents, a list per provider over the provider's own (the
// agency's `docs/peak-hours.md`).

import type { PeakHoursAsk } from "./axes";

// One window as the agency answers it, with the occurrence running or to come in epoch seconds.
export interface RestWindowView extends PeakHoursAsk {
  startsAt: number | null;
  endsAt: number | null;
}

export interface RestHoursView {
  name: string;
  label: string;
  // Whether the person's own list holds, the provider's hours otherwise.
  own: boolean;
  windows: RestWindowView[];
  defaults: RestWindowView[];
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
