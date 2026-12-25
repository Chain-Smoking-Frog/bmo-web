import { declaredPanels } from "./panel-lend";

import type { ConsoleScreen } from "#shared/console-bundles";

// The monitor screen the console keeps (docs/web.md, 「Monitor screen」), its tabs and the screen of one machine drawn
// by the panels services bring, and how a capacity reads.

// This machine, as the monitor's own address names it.
export const LOCAL_MACHINE = "local";

export interface MonitorTab {
  value: string;
  label: string;
  icon: string;
  administrator: boolean;
  // The service whose panel the tab draws, where it is one a service brings.
  service?: string;
}

// The monitor screen's tabs, kept in the address as `?tab=` (docs/web.md, 「Monitor screen」): the panels services bring,
// then the console's own logs. A service that also brings the screen of one thing under the monitor lists its tabs
// first, so the screen's own address opens on what that screen goes back to.
export function monitorTabs(screens: readonly ConsoleScreen[]): MonitorTab[] {
  const listing = new Set(declaredPanels(screens, "monitor-item").map((panel) => panel.service));
  const brought = declaredPanels(screens, "monitor-tab")
    .toSorted((one, other) => Number(listing.has(other.service)) - Number(listing.has(one.service)))
    .map(({ service, name, title, icon }) => ({ value: name, label: title, icon, administrator: false, service }));

  return [...brought, LOGS_TAB];
}

export const LOGS_TAB: MonitorTab = { value: "logs", label: "hardware.label.tab_logs", icon: "i-material-symbols-receipt-long-outline", administrator: true };

// A capacity in kilobytes, in the largest unit that keeps it at or above one — GB below a
// terabyte, TB past it — as its figure to one place and its unit.
function capacity(kb: number): { figure: string; unit: "GB" | "TB" } {
  const tb = kb / 1024 ** 3;
  const [value, unit] = tb >= 1 ? [tb, "TB" as const] : [kb / 1024 / 1024, "GB" as const];

  return { figure: value.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), unit };
}

export function capacityText(kb: number): string {
  const { figure, unit } = capacity(kb);

  return `${figure} ${unit}`;
}
