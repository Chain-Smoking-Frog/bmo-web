<template>
  <!-- What an item's tooltip holds, wherever it stands (docs/web.md, 「An item by its number」). -->
  <span class="flex min-w-0 flex-col gap-1 py-1 text-sm">
    <template v-if="lines !== null">
      <span class="break-words font-medium text-highlighted">{{ lines.head }}</span>
      <span class="break-words text-toned">{{ lines.detail }}</span>
    </template>
    <span v-else-if="reading.kind !== 'unread'" :class="reading.kind === 'failed' ? 'text-error' : 'text-toned'">{{ itemTipLabel(t, props.id, reading) }}</span>
    <SkeletonStatus v-else as="span" :label="$t('todo.status.item_loading')" class="flex flex-col gap-1">
      <SkeletonBar class="h-4 w-56" />
      <SkeletonBar class="h-4 w-28" />
    </SkeletonStatus>
    <slot name="more" />
  </span>
</template>

<script setup lang="ts">
import { itemTipLabel, itemTipLines, useItemTip } from "~/domain/item-tips";

const props = defineProps<{ id: number | null }>();

const { t } = useI18n();
const { reading } = useItemTip(() => props.id);

const lines = computed(() => (reading.value.kind === "item" ? itemTipLines(t, reading.value.item) : null));
</script>
