import { dayKey, toUnixSeconds } from "bmo-ui/app/domain/time";

import { accountName } from "./nodes";
import { countText } from "./numbers";

import type { GatewayMember, PersonalSupplyKey, SupplyAppliedPlan, SupplyCataloguePlan, SupplyMe, SupplyOrgPlans, SupplyPlanEntry, SupplyReason, SupplySource, SupplyUnit } from "#shared/supply";
import type { ClaudeAccountView } from "#shared/types";
import type { Translate } from "#shared/wording";
import type { ComputedRef } from "vue";

// Supply as the console's screens read it (docs/web.md, the supply sections): the two sources and the words each is
// shown by, the states a row carries, and the numbers as a person sees them. Every refusal of a write belongs to
// the account service or the agency, and is said by the pack's sentence for its code; nothing here decides.

/** The sources, in the order a run walks them and the screens list them; `stop` always last. */
export const SUPPLY_SOURCES: readonly { value: SupplySource; label: string }[] = [
  { value: "personal", label: "supply.label.source_personal" },
  { value: "organisation", label: "supply.label.source_organisation" },
  { value: "stop", label: "supply.label.source_stop" }
];

/** The provider names a person's own supply stands under: the gateway roads' products, as they name themselves. */
export const SUPPLY_ROADS: readonly { value: string; label: string }[] = [
  { value: "claude", label: "supply.label.road_claude" },
  { value: "codex", label: "supply.label.road_codex" },
  { value: "deepseek", label: "supply.label.road_deepseek" },
  { value: "openrouter", label: "supply.label.road_openrouter" }
];

/** The word a source is shown by, whole from the pack. */
export function sourceLabel(t: Translate, source: SupplySource): string {
  return t(SUPPLY_SOURCES.find((one) => one.value === source)?.label ?? "supply.label.source_stop");
}

/** The one line a closed source is given: which layer closed it, in the pack's words. */
export function sourceReasonText(t: Translate, reason: SupplyReason): string {
  const keys: Record<SupplyReason, string> = {
    "blocked-by-organisation": "supply.label.reason_blocked_by_organisation",
    "blocked-by-administrator": "supply.label.reason_blocked_by_administrator"
  };

  return t(keys[reason]);
}

// What one's own Claude login can do now, in the pack's word: a login never signed in says so, a login that has
// ended needs a person, one whose usage is all used up needs waiting, an off one is only switched back on, and the
// rest go out.
export function loginStatus(t: Translate, account: ClaudeAccountView, nowSeconds: number): { label: string; tone: string; icon: string } {
  if (!account.enabled) {
    return { label: t("supply.label.login_off"), tone: "text-muted", icon: "i-material-symbols-block-outline" };
  }

  if (account.login === "none") {
    return { label: t("supply.label.login_none"), tone: "text-error", icon: "i-material-symbols-error-outline" };
  }

  if (account.login === "gone") {
    return { label: t("supply.label.login_needed"), tone: "text-error", icon: "i-material-symbols-error-outline" };
  }

  if (account.restUntil !== null && account.restUntil > nowSeconds) {
    return { label: t("supply.label.usage_exhausted"), tone: "text-warning", icon: "i-material-symbols-hourglass-top" };
  }

  return { label: t("supply.label.usable"), tone: "text-success", icon: "i-material-symbols-check-circle-outline" };
}

// What one's own gateway key can do now: a key the road refused says so until it is switched back on, and a key
// that is off is only waiting to be thrown.
export function keyStatus(t: Translate, key: PersonalSupplyKey): { label: string; tone: string; icon: string } {
  if (!key.enabled) {
    return { label: t("supply.label.login_off"), tone: "text-muted", icon: "i-material-symbols-block-outline" };
  }

  if (key.refusedAt !== null) {
    return { label: t("supply.label.refused"), tone: "text-error", icon: "i-material-symbols-error-outline" };
  }

  return { label: t("supply.label.usable"), tone: "text-success", icon: "i-material-symbols-check-circle-outline" };
}

// What one's own Anthropic API key, a Claude account of theirs with no login, can do now: it holds no login to need
// or lose, so it is off, resting under its window's reset, or usable.
export function accountKeyStatus(t: Translate, account: ClaudeAccountView, nowSeconds: number): { label: string; tone: string; icon: string } {
  if (!account.enabled) {
    return { label: t("supply.label.login_off"), tone: "text-muted", icon: "i-material-symbols-block-outline" };
  }

  if (account.restUntil !== null && account.restUntil > nowSeconds) {
    return { label: t("supply.label.usage_exhausted"), tone: "text-warning", icon: "i-material-symbols-hourglass-top" };
  }

  return { label: t("supply.label.usable"), tone: "text-success", icon: "i-material-symbols-check-circle-outline" };
}

/** The provider a key stands under, in its own words; a road the console names none for stands as the agency wrote
 * it — a name of a thing, shown as it is kept, as a role key is. */
export function roadLabel(t: Translate, road: string): string {
  const known = SUPPLY_ROADS.find((one) => one.value === road);

  return known === undefined ? road : t(known.label);
}

/** The same for an administrator's read of whose providers: names alone, so an unknown one stands as it was answered. */
export function providerLabel(t: Translate, provider: string): string {
  const known = SUPPLY_ROADS.find((one) => one.value === provider);

  return known === undefined ? provider : t(known.label);
}

/** A figure in credits, whole with its thousands and the console's own word after it. */
export function creditsText(t: Translate, credits: number): string {
  return t("supply.label.credits_count", { n: countText(credits) });
}

/** A cost in millionths of a dollar, shown as the dollars it is. */
export function costText(micros: number): string {
  return `US$${(micros / 1_000_000).toFixed(2)}`;
}

/** A price in whole won, and the console's own word after it. */
export function wonText(t: Translate, price: number): string {
  return t("supply.label.won", { n: countText(price) });
}

// The units a supply tab may stand for, read once where a screen needs to know whether to stand one at all
// (docs/web.md, 「System and organisation」, the supply tab): the companies the account service's roster read gives the reader —
// every one for the administrator, the companies whose own unit they head for anyone else, none for the rest. The
// service judges each read and write of a unit on its own; a unit this list names none for is refused, and its
// reason is said where the read was to stand. A read that failed is no units: the tab a refused read opens would
// only say its reason again.
export function useSupplyUnits(): ComputedRef<SupplyUnit[]> {
  const { data, status } = useFetch<SupplyUnit[]>("/api/supply/units", { key: "supply-units", lazy: true, server: false, default: () => [] });

  // The units last answered stand while a tab that reads them asks them again as it opens, so the organisations the
  // screen lists, and the tab standing, never fall away for the length of that read; a read that failed holds none.
  return computed(() => (status.value === "error" ? [] : (data.value ?? [])));
}

// Whether the reader may open a supply tab somewhere, and whether the read that says so has answered: known once it
// has, in either direction, and the answer stands — a tab that reads the units itself asks them again as it opens,
// and that read must not make the reader unknown and take the tab away.
export interface SupplyReaderStanding {
  opens: boolean;
  known: boolean;
}

export function useSupplyReader(): ComputedRef<SupplyReaderStanding> {
  const { status } = useFetch<SupplyUnit[]>("/api/supply/units", { key: "supply-units", lazy: true, server: false, default: () => [] });
  const units = useSupplyUnits();
  const answered = ref(false);

  watch(
    status,
    (now) => {
      if (now === "success" || now === "error") answered.value = true;
    },
    { immediate: true }
  );

  return computed(() => ({ opens: units.value.length > 0, known: answered.value }));
}

/** A plan's period, in the console's words where they are known; another stands as the service wrote it. */
export function periodLabel(t: Translate, period: string): string {
  const keys: Record<string, string> = { day: "supply.label.period_day", week: "supply.label.period_week", month: "supply.label.period_month", quarter: "supply.label.period_quarter", year: "supply.label.period_year" };
  const key = keys[period];

  return key === undefined ? period : t(key);
}

/** A unit named for a picker: its own name with the names above it, the path the reader's list can see. */
export function unitPathLabel(units: readonly SupplyUnit[], unit: SupplyUnit): string {
  const byId = new Map(units.map((one) => [one.id, one]));
  const names = [unit.name];
  let at = unit.parent === null ? undefined : byId.get(unit.parent);
  let guard = 0;

  while (at !== undefined && guard < 20 && !names.includes(at.name)) {
    names.unshift(at.name);
    at = at.parent === null || at.parent === undefined ? undefined : byId.get(at.parent);
    guard += 1;
  }

  return names.join(" › ");
}

// The settings' supply sources (docs/web.md, 「Settings」, the supply section): every source the reader's runs may go out
// on, each standing as the view says it does.

/** One source as the reader's screen shows it: open, in the order a run walks it, or closed with the layer that
 * closed it. */
export interface SourceRow {
  source: SupplySource;
  open: boolean;
  reason: SupplyReason | null;
}

/** The reader's sources as their rows stand: the open ones in the order a run walks them, then the ones a layer
 * closed, each with its reason. The organisation's own supply stands only where the platform offers it to the
 * reader's company. */
export function sourceRows(me: Pick<SupplyMe, "order" | "sources">): SourceRow[] {
  const shown = me.sources.filter((one) => one.source !== "stop" && !(one.source === "organisation" && !one.allowed && one.reason === "blocked-by-administrator"));
  const open: SupplySource[] = me.order.filter((one) => one !== "stop");

  return [
    ...open.map((source): SourceRow => ({ source, open: true, reason: null })),
    ...shown.filter((one) => !open.includes(one.source)).map((one): SourceRow => ({ source: one.source, open: false, reason: one.reason ?? null }))
  ];
}

// Whose a piece of supply is (docs/web.md, 「System and organisation」, the providers tab): the platform's, one person's,
// or one organisation unit's.

/** A gateway road's owner: one account or one unit every member of the road names, with the unit's name as it was read. */
export interface RoadOwner {
  kind: "account" | "unit";
  id: string;
  name: string | null;
}

/** The owner a gateway road belongs to: the one account, or the one unit, every member of the road names where every
 * one names the same; none where the road is the platform's, mixed, or has no member. */
export function roadOwner(members: readonly GatewayMember[], road: string): RoadOwner | null {
  const held = members.filter((one) => one.road === road);
  const first = held[0];

  if (first === undefined) return null;

  if (first.account !== null && held.every((one) => one.account === first.account)) return { kind: "account", id: first.account, name: null };
  if (first.unit !== null && held.every((one) => one.unit === first.unit)) return { kind: "unit", id: first.unit, name: first.unitLabel };

  return null;
}

/** The words a row says whose it is: the platform's, one person's with the name the person's account goes by, or one
 * organisation's with the unit's name, each after a middle dot. An owner is read by its number whichever way a unit
 * wrote it, text or a number. */
export function ownerText(t: Translate, owner: string | number | null | undefined, names: ReadonlyMap<string, string>): string {
  const name = accountName(t, names, owner === null || owner === undefined ? null : String(owner));

  return name === null ? t("supply.label.owner_shared") : t("supply.label.owner_personal", { name });
}

/** A Claude account's owner as its row says it: the unit's name where a platform account is given to one, the bare
 * word where no read named that unit, and otherwise whose it is by its person. */
export function accountOwnerLine(t: Translate, account: Pick<ClaudeAccountView, "userId" | "unitId">, names: ReadonlyMap<string, string>, unitName: (unit: number) => string | null): string {
  if (account.unitId !== null && account.unitId !== undefined) {
    const name = unitName(account.unitId);

    return name === null ? t("supply.label.owner_unit") : t("supply.label.owner_unit_named", { name });
  }

  return ownerText(t, account.userId, names);
}

/** A gateway road's owner as its row says it: the platform's where none owns it whole, one person's, or the unit's
 * name where the road is an organisation's; a unit no read named stands by the bare word. */
export function roadOwnerLine(t: Translate, owner: RoadOwner | null | undefined, names: ReadonlyMap<string, string>): string {
  if (owner === null || owner === undefined) return t("supply.label.owner_shared");
  if (owner.kind === "unit") return owner.name === null ? t("supply.label.owner_unit") : t("supply.label.owner_unit_named", { name: owner.name });

  return ownerText(t, owner.id, names);
}

// An organisation's plans (docs/web.md, 「System and organisation」, the plans tab): the one it runs on and those it is shown.

/** The choice of none among a dialog's plans, since a choice's value is never empty. */
export const NO_PLAN = "none";

/** The dialog's choice the plan applied stands as: its id, or none. */
export function planChoice(applied: Pick<SupplyAppliedPlan, "plan"> | null): string {
  return applied === null ? NO_PLAN : String(applied.plan);
}

/** The plan applied as a plan row shows it, read off the answer itself, whatever its exposure. */
export function appliedPlanEntry(applied: SupplyAppliedPlan): SupplyPlanEntry {
  return { id: applied.plan, name: applied.name, price: applied.price, scope: applied.scope === "personal" ? "personal" : "organisation", period: applied.period, includedCredits: applied.includedCredits, creditsUsable: applied.creditsUsable };
}

/** The plans an apply dialog lists after none: the plan applied first where it is shown no longer, so the dialog opens
 * on a choice it holds, then the plans shown. */
export function applyChoices(plans: Pick<SupplyOrgPlans, "exposed" | "applied">): SupplyPlanEntry[] {
  const applied = plans.applied;

  return applied === null || plans.exposed.some((one) => one.id === applied.plan) ? [...plans.exposed] : [appliedPlanEntry(applied), ...plans.exposed];
}

/** How long the plan applied has run and runs on: the day it was applied to the day its period ends. */
export function planTermText(t: Translate, applied: Pick<SupplyAppliedPlan, "since" | "periodEnd">): string {
  return t("supply.label.plan_term_line", { since: dayKey(toUnixSeconds(applied.since)), end: dayKey(toUnixSeconds(applied.periodEnd)) });
}

/** The plans an organisation is shown once one plan's switch is thrown, the rest as they stand, in the list's order. */
export function withExposure(catalogue: readonly Pick<SupplyCataloguePlan, "id" | "exposed">[], plan: number, on: boolean): number[] {
  return catalogue.filter((one) => (one.id === plan ? on : one.exposed)).map((one) => one.id);
}
