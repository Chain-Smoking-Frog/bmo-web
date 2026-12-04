<template>
  <UTooltip :text="$t('todo.action.open_todo')">
    <UButton
      class="shrink-0 xl:hidden"
      icon="i-material-symbols-checklist-rtl"
      color="neutral"
      variant="ghost"
      :aria-label="$t('todo.action.open_todo')"
      @click="open"
    />
  </UTooltip>
</template>

<script setup lang="ts">
import { useSideTab } from "~/domain/side-panel";

// The layout keeps the drawer alive; each page only provides its entrance, which opens it on the TODO tab.
const todoOpen = useState<boolean>("todo-open", () => false);
const tab = useSideTab();

function open(): void {
  tab.value = "todo";
  todoOpen.value = true;
}
</script>
