<!-- The Monitor screen (docs/web.md, 「Monitor screen」): the tabs services bring as panels, then for the administrator
     Logs, what the machine's background units wrote, a tab each under the title bar. The tab stands in the address, so
     a link opens it and moving between them is a step of the history; only the open tab reads anything. The logs tab's
     filters stand at the right end of the same row. -->
<template>
  <!-- The logs are a log, so they reach the panel's edges with no padding round them; a panel's tab keeps the
       panel's room. -->
  <UDashboardPanel id="monitor" :ui="{ body: tab === 'logs' ? 'p-0 sm:p-0 [&>*]:max-w-none' : '[&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.monitor')" icon="i-material-symbols-monitor-heart-outline" />

      <div :class="['flex h-12 shrink-0 items-center sm:ps-4 sm:pe-4', TAB_ROW_LINE]">
        <UTabs
          :model-value="tab ?? undefined"
          :items="tabItems"
          :content="false"
          color="neutral"
          variant="link"
          size="sm"
          class="min-w-0 flex-1 self-stretch overflow-x-auto [scrollbar-width:none]"
          :ui="TAB_ROW_UI"
          :aria-label="$t('hardware.aria.monitor_tabs')"
          @update:model-value="(value: string | number) => setTab(String(value))"
        />
        <MonitorLogFilters v-if="tab === 'logs'" class="shrink-0 ps-2 pe-4 sm:pe-0" />
      </div>
    </template>

    <template #body>
      <MonitorLogs v-if="tab === 'logs'" />
      <component :is="panel.component" v-else-if="panel !== null" :key="tab" />
      <ContentSkeleton v-else-if="tab !== null" :rows="6" :label="$t('common.status.loading')" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { useAdministrator } from "~/domain/access";
import { useConsoleScreens } from "~/domain/console-screens";
import { monitorTabs } from "~/domain/hardware";
import { CONSOLE_PANELS, NO_PANELS } from "~/domain/panel-lend";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";

import type { ConsolePanelOffer } from "~/domain/panel-lend";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const administrator = useAdministrator();
const screens = useConsoleScreens();
const panels = inject<ConsolePanelOffer>(CONSOLE_PANELS, NO_PANELS);
const brought = panels.at("monitor-tab");
// The logs are the administrator's alone: a member who opens their address stands on the first tab. A tab whose panel's
// bundle did not load is left out.
const shown = computed(() =>
  monitorTabs(screens.value).filter((one) => (administrator.value || !one.administrator) && (one.service === undefined || !panels.missing(one.service, one.value)))
);
const open = computed(() => shown.value.find((one) => one.value === route.query.tab) ?? shown.value[0] ?? null);
const tab = computed(() => open.value?.value ?? null);
const panel = computed(() => brought.value.find((one) => one.service === open.value?.service && one.name === open.value?.value) ?? null);
// On a phone the names are what a reader picks a tab by, so the marks are what gives way.
const narrow = useNarrow();
const tabItems = computed(() => shown.value.map((one) => (narrow.value ? { value: one.value, label: t(one.label) } : { value: one.value, icon: one.icon, label: t(one.label) })));

function setTab(next: string): void {
  if (next === tab.value || !shown.value.some((one) => one.value === next)) return;

  // A tab's filters belong to it, so moving to another tab leaves them behind.
  void router.push({ query: { tab: next === shown.value[0]?.value ? undefined : next } });
}
</script>
