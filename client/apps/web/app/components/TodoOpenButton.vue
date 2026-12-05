<template>
  <!-- Below the width the panel stands beside the page, the one entrance to its drawer, counting what waits on him. -->
  <UTooltip :text="$t('todo.action.open_todo')">
    <UChip :text="notices.count.value" :show="notices.count.value > 0" color="warning" size="3xl" inset class="xl:hidden" :ui="{ base: 'select-none tabular-nums' }">
      <UButton
        class="shrink-0"
        icon="i-material-symbols-checklist-rtl"
        color="neutral"
        variant="ghost"
        :aria-label="notices.count.value > 0 ? `${$t('todo.action.open_todo')} · ${notices.count.value}` : $t('todo.action.open_todo')"
        data-notice-count
        @click="open"
      />
    </UChip>
  </UTooltip>
</template>

<script setup lang="ts">
import { useOwnerNotices, useSideTab } from "~/domain/side-panel";

// The layout keeps the drawer alive; each page only provides its entrance, which opens it on the TODO tab.
const todoOpen = useState<boolean>("todo-open", () => false);
const tab = useSideTab();
const { t } = useI18n();
const notices = useOwnerNotices(t);

// It opens on the notices where something waits on him, else on TODO.
function open(): void {
  tab.value = notices.count.value > 0 ? "notices" : "todo";
  todoOpen.value = true;
}
</script>
