import { decidedLine } from "~/domain/chain-decided";

import type { OwnProvider, OwnRoad } from "#shared/own-agents";
import type { Translate } from "#shared/wording";

// What the reader's own supply allows a road of their own agent to name: every provider with who closed it, and where
// a provider's models are read, each saying whether their supply carries it.
export interface RoadSupply {
  providers: readonly OwnProvider[];
  modelsUrl: (provider: string) => string;
}

/** What marks a provider closed to the reader off in a choice, saying who closed it; nothing for one standing open. */
export function closedMark(t: Translate, provider: OwnProvider | undefined): { disabled?: true; description?: string } {
  if (provider === undefined || provider.off === null) return {};

  return { disabled: true, description: `${t("own_agents.label.provider_off")} · ${decidedLine(t, provider.offBy) ?? t("org_agents.label.decided_unit")}` };
}

// A road as one line a person reads (docs/web.md, 「Settings」, the own-agents section; 「System and organisation」, the agents
// tab): the provider by its label, the model and the effort, joined by middle dots; a road naming none by the words the
// screen says that stands for.

/** The line a road stands as, `none` where it names none. */
export function roadLine(road: OwnRoad | null, providers: readonly OwnProvider[], none: string): string {
  if (road === null) return none;

  const label = providers.find((one) => one.name === road.provider)?.label ?? road.provider;

  return [label, road.model, road.effort].filter((part): part is string => part !== null && part !== "").join(" · ");
}

// A switch the agent's row holds, by the key its save names it under (the row's settings dialog).
export interface RowSwitch {
  key: string;
  label: string;
  description?: string;
  value: boolean;
  disabled?: boolean;
  // The title of the group of switches it stands in, where it stands in one; the switches of a group follow each other.
  group?: string;
}

/** A row's switches as its form lays them: each run of switches naming the same group under that group's title, the
 * others each on its own. */
export function switchSections(switches: readonly RowSwitch[]): { title: string | null; switches: RowSwitch[] }[] {
  const sections: { title: string | null; switches: RowSwitch[] }[] = [];

  for (const one of switches) {
    const last = sections.at(-1);

    if (one.group !== undefined && last?.title === one.group) last.switches.push(one);
    else sections.push({ title: one.group ?? null, switches: [one] });
  }

  return sections;
}

// What one save changed: the road where it did, null for none; the switches that moved; the instruction's text where
// it changed, empty for none.
export interface RowChanges {
  road?: OwnRoad | null;
  switches: Record<string, boolean>;
  instruction?: string;
}
