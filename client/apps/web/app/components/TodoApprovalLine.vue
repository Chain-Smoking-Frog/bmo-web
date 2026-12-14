<template>
  <!-- The item's approval line in the modal's head (docs/web.md, the TODO modal): who asked, the recommendation where
       the item carries one and the latest approval, each name beside who gave it and when. -->
  <PairLine :rows="rows" :aria-label="$t('todo.aria.item_form')" data-item-approvals>
    <template v-for="cell in props.cells" :key="cell.key" #[cell.key]>
      <SkeletonStatus v-if="cell.who === null" as="span" class="flex h-5 items-center" :label="$t('todo.status.approvals_loading')">
        <SkeletonBar class="h-4 w-32" />
      </SkeletonStatus>
      <span v-else class="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span class="min-w-0 break-words" :class="TONES[cell.tone]">{{ cell.who }}</span>
        <span v-if="cell.at !== null" class="tabular-nums text-muted">{{ formatDayClock(cell.at) }}</span>
      </span>
    </template>
  </PairLine>
</template>

<script setup lang="ts">
import { formatDayClock } from "bmo-ui/app/domain/time";

import PairLine from "./PairLine.vue";

import type { PairRow } from "~/domain/pair-rows";
import type { ApprovalCell } from "~/domain/todos";

interface Props {
  cells: readonly ApprovalCell[];
}

const props = defineProps<Props>();

const rows = computed<PairRow[]>(() => props.cells.map((cell) => ({ key: cell.key, label: cell.label, under: cell.tip ?? undefined })));

// The recommendation wears its own colour, as the approval record draws it, so it is never read as an approval; an
// approval still awaited stands in the warning colour.
const TONES: Record<ApprovalCell["tone"], string> = {
  given: "text-highlighted",
  recommended: "badge-ink text-info",
  awaiting: "text-warning",
  quiet: "text-muted"
};
</script>
