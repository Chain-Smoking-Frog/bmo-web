<template>
  <!-- What waits on him, counted in the title bar on every screen: pressed, the side panel opens on its notices. -->
  <UTooltip :text="$t('side.action.open_notices')">
    <UChip :text="notices.count.value" :show="notices.count.value > 0" color="warning" size="3xl" inset :ui="{ base: 'select-none tabular-nums' }">
      <UButton
        class="shrink-0"
        icon="i-material-symbols-notifications-outline"
        color="neutral"
        variant="ghost"
        :aria-label="`${$t('side.action.open_notices')} · ${notices.count.value}`"
        data-notice-count
        @click="open"
      />
    </UChip>
  </UTooltip>
</template>

<script setup lang="ts">
import { useOwnerNotices, useSideTab } from "~/domain/side-panel";
import { useTodoPanelLayout } from "~/domain/todo-settings";
import { useNarrow } from "bmo-ui/app/domain/screen";

const { t } = useI18n();
const notices = useOwnerNotices(t);
const tab = useSideTab();
const { setCollapsed } = useTodoPanelLayout();
const todoOpen = useState<boolean>("todo-open", () => false);
const asideShown = useNarrow("(min-width: 1280px)");

function open(): void {
  tab.value = "notices";
  if (asideShown.value) setCollapsed(false);
  else todoOpen.value = true;
}
</script>
