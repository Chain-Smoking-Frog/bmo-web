<!-- One thing under the monitor (docs/web.md, 「Monitor screen」): the screen of the machine the address names, drawn by
     the panel a service brings for it under the console's title bar and the way back. -->
<template>
  <UDashboardPanel id="monitor-machine" :ui="{ body: '[&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="declared === null ? undefined : $t(declared.title)" :icon="declared?.icon" />

      <!-- The screen's own row under the bar, holding the way back to the monitor at its left end. -->
      <div :class="['flex h-12 shrink-0 items-center gap-2 px-4', TAB_ROW_LINE]" data-screen-row>
        <UTooltip :text="$t('common.action.back')">
          <UButton to="/monitor" size="sm" square color="neutral" variant="ghost" icon="i-material-symbols-arrow-back" :aria-label="$t('common.action.back')" />
        </UTooltip>
      </div>
    </template>

    <template #body>
      <component :is="one.component" v-for="one in brought" :key="`${one.service}/${one.name}/${item}`" :item="item" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { TAB_ROW_LINE } from "bmo-ui/app/domain/tabs";

import { useConsoleScreens } from "~/domain/console-screens";
import { LOCAL_MACHINE } from "~/domain/hardware";
import { CONSOLE_PANELS, declaredPanels, NO_PANELS } from "~/domain/panel-lend";

import type { ConsolePanelOffer } from "~/domain/panel-lend";

const route = useRoute();
const item = computed(() => String(route.params.machine ?? LOCAL_MACHINE));

const screens = useConsoleScreens();
const declared = computed(() => declaredPanels(screens.value, "monitor-item")[0] ?? null);
const brought = inject<ConsolePanelOffer>(CONSOLE_PANELS, NO_PANELS).at("monitor-item");
</script>
