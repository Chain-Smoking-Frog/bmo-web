<template>
  <!-- The providers tab of the administration screen (docs/web.md, 「System and organisation」, the providers tab): every
       provider the agency carries in its one form as a row of one table, the built-in ones in its order and the custom
       ones after them — its name, whether it answers now and why not, what it has left, whose its gateway road is where
       one account or one unit owns it all, and whether the owner's switch is on. The row's settings button opens its
       settings: the switch, taking effect as it is thrown, a workspace provider's key and workspace, and a custom
       provider's addresses and models with the way to its form; a custom provider is removed from its menu and added
       by the tab row's add. The deploy queue and the notices
       stand on a page of their own. The page names the section, so its first group carries no title of its own.
       Whether each provider's key stands is a column, read from the administrator's secret vault by the name of its
       key file; the key itself is set in the provider's settings and never read back. The platform's Claude accounts
       stand on the organisation screen's supply tab with the platform chosen. Each stands as a group under its heading, keeping its place with a
       skeleton while it is first read. -->
  <div class="flex flex-col gap-4">
    <ReadFailure :failure="usageFailure" :message="usageFailureText" :reading="usageReading" @retry="refreshUsage()" />

    <section class="flex min-w-0 flex-col" :aria-label="$t('agents.label.agent_provider')" data-providers>
      <DataTableSkeleton v-if="providers === undefined && status !== 'error' && !providersRetrying" layout="own" :headers="tableHeaders(columns)" :rows="4" :label="$t('agents.status.providers_loading')" />

      <div v-else-if="providers === undefined" class="flex flex-col items-end gap-3 py-3">
        <UAlert class="w-full" color="error" variant="subtle" :description="$t('agents.error.providers_read_failed')" />
        <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="providersRetrying" @click="retryProviders" />
      </div>

      <SettingsTable v-else layout="own" :data="providers" fit :columns="columns" :row-key="(row: ProviderFormView) => row.name" data-providers-table>
        <template #provider-cell="{ row }">
          <span :class="CELL_TEXT" class="ps-4" :data-provider="row.original.name">
            <span class="flex min-w-0 items-center gap-2">
              <span class="truncate text-sm font-medium" :class="row.original.enabled ? 'text-highlighted' : 'text-dimmed'">{{ row.original.label }}</span>
              <UBadge v-if="!row.original.builtIn" color="neutral" variant="outline" size="sm" :label="$t('agents.status.provider_custom')" />
            </span>
            <span v-if="!row.original.builtIn" class="truncate text-sm text-muted" data-provider-models>{{ modelsLine(row.original) }}</span>
          </span>
        </template>

        <!-- Whether it answers now: a mark, and why not where it cannot. -->
        <template #state-cell="{ row }">
          <span :class="CELL_TEXT_LINE" class="w-full">
            <UIcon :name="markOf(row.original).icon" class="size-4 shrink-0" :class="markOf(row.original).tone" />
            <HintTip v-if="row.original.reason !== null" :text="row.original.reasonEnglish ?? undefined" :disabled="row.original.reasonEnglish === null" class="min-w-0">
              <span class="block truncate text-sm text-warning" data-provider-reason>{{ row.original.reason }}</span>
            </HintTip>
          </span>
        </template>

        <!-- What it has left — the slot the chat runs on where it holds no login, its own road's balance, and each of its
             accounts the Claude list does not carry, under that account's name — as the title bar's panel reads it. -->
        <template #usage-cell="{ row }">
          <span :class="CELL_TEXT" class="w-full gap-1">
            <!-- The figures keep the width their bars and words need, so the column is laid out at it. -->
            <span v-for="group in groupsOf(row.original)" :key="group.id" class="flex w-60 max-w-full flex-col gap-1" :data-provider-usage="group.id">
              <span v-if="group.name !== null" class="min-w-0 truncate text-sm text-muted">{{ loginText($t, group.name, group.loginNumber) }}</span>
              <UsageFigures :group="group" :now="now" />
            </span>
            <span v-if="groupsOf(row.original).length === 0" class="text-sm text-muted">{{ $t("common.label.none") }}</span>
          </span>
        </template>

        <!-- Whether the key it reads from a file stands and when it changed; a provider reading none has no key to say. -->
        <template #key-cell="{ row }">
          <span :class="CELL_TEXT" class="w-full" :data-provider-key-cell="row.original.name">
            <span v-if="row.original.keyFile === null" class="text-sm text-muted">{{ $t("common.label.not_applicable") }}</span>
            <span v-else-if="keyOf(row.original.keyFile) !== null" class="flex min-w-0 flex-col text-sm tabular-nums text-muted" data-provider-key-status="held">
              <span>{{ $t("agents.label.key_present") }}</span>
              <span>{{ formatStamp(Math.floor(keyOf(row.original.keyFile)!.changedAt / 1000)) }}</span>
            </span>
            <span v-else-if="secrets !== undefined" class="break-words text-sm text-warning" data-provider-key-status="missing">{{ $t("agents.label.key_missing") }}</span>
            <span v-else class="text-sm text-muted">{{ $t("agents.label.key_unread") }}</span>
          </span>
        </template>

        <template #owner-cell="{ row }">
          <span :class="CELL_TEXT" class="w-full">
            <span v-if="owners.has(row.original.name)" class="truncate text-sm text-muted" data-provider-owner>{{ roadOwnerLine($t, owners.get(row.original.name), names) }}</span>
            <span v-else class="text-sm text-muted">{{ $t("common.label.none") }}</span>
          </span>
        </template>

        <template #enabled-cell="{ row }">
          <span :class="CELL_TEXT">
            <span class="whitespace-nowrap text-sm" :class="row.original.enabled ? 'text-highlighted' : 'text-muted'" data-provider-enabled>{{ row.original.enabled ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
          </span>
        </template>

        <!-- The row's settings button, then a custom provider's menu. -->
        <template #actions-cell="{ row }">
          <span class="flex h-full min-h-12 items-center justify-end gap-1 pe-2">
            <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.original.label })" data-row-settings @click="openSettings(row.original)" />
            <UDropdownMenu v-if="!row.original.builtIn" :items="menuOf(row.original)" :content="{ align: 'end' }">
              <UTooltip :text="$t('common.aria.menu_of', { name: row.original.label })">
                <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: row.original.label })" />
              </UTooltip>
            </UDropdownMenu>
          </span>
        </template>
      </SettingsTable>
    </section>

    <ProviderSettingsDialog
      v-model:open="settingsOpen"
      :provider="settingsFor"
      :switching="settingsFor !== null && switching === settingsFor.name"
      :models-line="settingsFor === null ? '' : modelsLine(settingsFor)"
      @switch="(on: boolean) => settingsFor !== null && void throwSwitch(settingsFor, on)"
      @changed="(answered: ProviderView) => void replaced(answered)"
      @key-saved="void keySaved()"
      @edit="editCustom()"
    />

    <ProviderFormDialog ref="dialog" @saved="(saved: ProviderFormView) => void stood(saved)" />

  </div>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";
import { useIsland } from "bmo-ui/app/domain/island";

import { loginText } from "#shared/claude-logins";
import { emptyFallbackView } from "~/domain/agent-settings";

import { useConfirm } from "~/domain/confirm";
import { CELL_TEXT, CELL_TEXT_LINE } from "~/domain/settings-cells";
import { useReadFailure } from "~/domain/events";
import { useAccountNames } from "~/domain/nodes";
import { useProviderKeys } from "~/domain/provider-keys";
import { roadOwner, roadOwnerLine } from "~/domain/supply";
import { platformGroups, providerGroups } from "~/domain/usage";
import { useUsageRead } from "~/domain/usage-read";

import type { ProviderFormView, ProviderView } from "#shared/axes";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { GatewayMember } from "#shared/supply";
import type { FallbackView } from "#shared/types";
import type { UsageGroup } from "~/domain/usage";
import type { SettingsColumn } from "~/domain/settings-columns";

const { t } = useI18n();
const island = useIsland(t);

const askFirst = useConfirm();

// Every provider in the one form, the administrator's alone; the road choosers elsewhere read the providers a road
// names under a key of their own.
const { data: providers, refresh, status } = useFetch<ProviderFormView[]>("/api/provider-forms", { key: "agency-provider-forms", lazy: true, server: false });
// Which key files the vault holds, to say whether each provider's key stands.
const { secrets, keyOf, refresh: refreshKeys } = useProviderKeys();
const dialog = ref<{ openAdd: () => void; openEdit: (provider: ProviderFormView) => void } | null>(null);

// Whose each gateway road and each Claude account is, read off the gateway's members and the accounts' own owners, the
// person named as their account goes by. A read that fails leaves a road's line unsaid, as a road no one person owns.
const { data: members } = useFetch<GatewayMember[]>("/api/gateway-members", { key: "gateway-members", lazy: true, server: false, default: () => [] });
const { names } = useAccountNames();
// Each provider's road owned whole by one person, by the provider's name.
const owners = computed(() => new Map((providers.value ?? []).flatMap((one) => {
  const owner = roadOwner(members.value ?? [], one.name);

  return owner === null ? [] : [[one.name, owner] as const];
})));
const { data: fallback } = useFetch<FallbackView>("/api/fallback", { key: "fallback", lazy: true, server: false, default: emptyFallbackView });


// What every provider and account of the platform's has left, read under the title bar's panel's key as its platform
// part; a failed read is said once above the groups and keeps what was read last.
const { usage, now, refresh: rereadUsage, error: usageError, reading: usageReading } = useUsageRead();
const groups = computed(() => platformGroups(usage.value));
// The accounts the Claude accounts list carries, on the organisation screen's supply tab.
const listedAccounts = computed(() => new Set(fallback.value.accounts.map((account) => account.id)));
const usageFailureText = computed(() => failureText(usageError.value, t("usage.error.read_failed")));

function refreshUsage(): void {
  void rereadUsage();
}

const usageFailure = useReadFailure({
  failed: () => usageError.value !== undefined && usageError.value !== null,
  reading: () => usageReading.value,
  reread: refreshUsage
});

function groupsOf(provider: ProviderView): UsageGroup[] {
  return providerGroups(groups.value, provider.name, listedAccounts.value);
}

// A failed first read of the providers asked again: the failure stands, its button spinning, until the answer lands.
const providersRetrying = ref(false);

async function retryProviders(): Promise<void> {
  providersRetrying.value = true;
  try {
    await refresh();
  } finally {
    providersRetrying.value = false;
  }
}

// A provider that is off, one that cannot answer now, and one that can.
function markOf(provider: ProviderFormView): { icon: string; tone: string } {
  if (!provider.enabled) return { icon: "i-material-symbols-block", tone: "text-muted" };

  return provider.reason === null ? { icon: "i-material-symbols-check-circle-outline", tone: "text-success" } : { icon: "i-material-symbols-warning-outline", tone: "text-warning" };
}

const switching = ref("");

// The owner's switch thrown at once; the agency refuses turning off the last one on, which a notice says.
// A provider the agency answered after a change of its own, standing in the list in place of the one read.
function replaced(answered: ProviderView): void {
  providers.value = (providers.value ?? []).map((one) => (one.name === answered.name ? { ...one, ...answered } : one));
}

// The models a custom provider lists, by the labels the registry shows them by, or a line saying it lists none.
function modelsLine(provider: ProviderFormView): string {
  const listed = (provider.models ?? []).map((one) => one.label ?? one.key);

  return listed.length === 0 ? t("agents.status.provider_no_models") : t("agents.status.provider_models", { models: listed.join(", ") });
}

function menuOf(provider: ProviderFormView): DropdownMenuItem[] {
  return [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => void remove(provider) }];
}

const columns = computed<SettingsColumn<ProviderFormView>[]>(() => [
  { id: "provider", header: t("agents.label.agent_provider"), ceiling: 200 },
  { id: "state", header: t("agents.label.column_state"), ceiling: 288, fold: 4 },
  { id: "key", header: t("agents.label.provider_key"), ceiling: 240, fold: 3 },
  { id: "usage", header: t("agents.label.column_usage"), ceiling: 320, fold: 2 },
  { id: "owner", header: t("agents.label.column_owner"), ceiling: 240, fold: 1 },
  { id: "enabled", header: t("agents.label.column_enabled"), fold: 5 },
  { id: "actions", header: "" }
]);

// The provider whose settings stand open, read afresh from the list so its switch shows what the agency answered.
const settingsName = ref<string | null>(null);
const settingsOpen = ref(false);
const settingsFor = computed(() => (providers.value ?? []).find((one) => one.name === settingsName.value) ?? null);

function openSettings(provider: ProviderFormView): void {
  settingsName.value = provider.name;
  settingsOpen.value = true;
}

// A custom provider's own form, opened in place of its settings.
function editCustom(): void {
  const provider = settingsFor.value;

  if (provider === null) return;

  settingsOpen.value = false;
  dialog.value?.openEdit(provider);
}

// A provider the dialog saved stands in place of the one read, or after the others where it is new; the switches
// elsewhere and the registered models it lays addresses on are read again.
async function stood(saved: ProviderFormView): Promise<void> {
  const held = providers.value ?? [];

  providers.value = held.some((one) => one.name === saved.name) ? held.map((one) => (one.name === saved.name ? saved : one)) : [...held, saved];
  await refreshNuxtData(["agency-providers", "models:all"]);
}

// A key saved changes whether the provider can answer, so the keys and the providers are read again.
async function keySaved(): Promise<void> {
  await Promise.all([refreshKeys(), refresh(), refreshNuxtData(["agency-providers", "models:all"])]);
}

// A removal is asked first, naming the provider; what the agency refuses it for is said in a notice.
async function remove(provider: ProviderFormView): Promise<void> {
  const taken = await askFirst({ title: t("agents.message.provider_delete_confirm"), item: provider.label, confirm: t("common.action.delete") });

  if (!taken) return;

  try {
    await $fetch(`/api/providers/${encodeURIComponent(provider.name)}`, { method: "DELETE" });
    providers.value = (providers.value ?? []).filter((one) => one.name !== provider.name);
    await refreshNuxtData(["agency-providers", "models:all"]);
  } catch (error) {
    island.say({ key: `provider:${provider.name}`, title: t("common.error.not_saved_named", { name: provider.label }), description: failureText(error, t("common.error.save_failed")), tone: "error" });
  }
}

async function throwSwitch(provider: ProviderFormView, on: boolean): Promise<void> {
  switching.value = provider.name;

  try {
    const answered = await $fetch<ProviderFormView>(`/api/providers/${encodeURIComponent(provider.name)}`, { method: "PATCH", body: { enabled: on } });

    providers.value = (providers.value ?? []).map((one) => (one.name === provider.name ? answered : one));
    void refreshNuxtData(["agency-providers", "models:all"]);
  } catch (error) {
    island.say({ key: `provider:${provider.name}`, title: t("common.error.not_saved_named", { name: provider.label }), description: failureText(error, t("common.error.save_failed")), tone: "error" });
  } finally {
    switching.value = "";
  }
}


// The tab row's add names this tab's add by its word and opens the custom provider's form empty.
defineExpose({ addLabel: computed(() => t("agents.title.provider_add")), addDisabled: computed(() => providers.value === undefined), openAdd: () => dialog.value?.openAdd() });
</script>
