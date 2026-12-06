import type { OwnProvider, OwnRoad } from "#shared/own-agents";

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
}

// What one save changed: the road where it did, null for none; the switches that moved; the instruction's text where
// it changed, empty for none.
export interface RowChanges {
  road?: OwnRoad | null;
  switches: Record<string, boolean>;
  instruction?: string;
}
