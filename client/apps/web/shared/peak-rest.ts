// The agents resting for their providers' peak hours (the agency's `docs/peak-hours.md`, 「An agent that rests at
// peak」; docs/web.md, 「What each agent is doing now」).

/** The reader's agents resting at peak, by name, each with the moment it is free in epoch seconds. */
export interface PeakRestView {
  until: Record<string, number>;
}
