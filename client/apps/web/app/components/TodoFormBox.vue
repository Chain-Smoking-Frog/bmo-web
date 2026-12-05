<template>
  <!-- An item's form block, where an approval form puts its approval box (docs/web.md, the TODO modal's form block):
       two boxes side by side, the approval line's, each cell its name over who gave it and when, and beside it whatever
       the dialog stands as the document's fields, where it stands any, both as tall as the block. Each takes the width
       it needs and no more: the assignment the width its cells side by side ask for, at most 32rem, and the approval
       line the rest of the block and every step the block grows by, so a wider dialog widens the line of names and
       moments rather than the space beside it. Where the row is short the block yields width rather than dropping to a
       row of its own: the assignment shrinks with the row, its cells wrapping inside their boxes, and the approval
       line takes what is left. Inside each box the cells are parted by lines and a tint, never boxed again. -->
  <section class="flex min-w-0 items-stretch gap-2 text-sm" :aria-label="$t('todo.aria.item_form')" data-item-form>
    <ol class="grid min-w-0 grow grid-cols-3 divide-x divide-default overflow-hidden rounded-lg border border-default" data-item-approvals>
      <li v-for="cell in props.cells" :key="cell.key" class="flex min-w-0 flex-col" :data-approval-cell="cell.key">
        <span class="flex h-8 items-center justify-center border-b border-default bg-muted text-muted">{{ cell.label }}</span>
        <SkeletonStatus v-if="cell.who === null" as="span" class="flex min-h-12 flex-1 items-center justify-center px-2" :label="$t('todo.status.approvals_loading')">
          <SkeletonBar class="h-4 w-2/3" />
        </SkeletonStatus>
        <span v-else class="flex min-h-12 flex-1 flex-col items-center justify-center px-2 py-1 text-center">
          <span class="max-w-full break-words" :class="TONES[cell.tone]">{{ cell.who }}</span>
          <span v-if="cell.at !== null" class="tabular-nums text-muted">{{ formatDayClock(cell.at) }}</span>
        </span>
      </li>
    </ol>

    <div v-if="$slots.default" class="flex min-w-0 max-w-128 flex-col overflow-hidden rounded-lg border border-default">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { formatDayClock } from "bmo-ui/app/domain/time";

import type { ApprovalCell } from "~/domain/todos";

interface Props {
  cells: readonly ApprovalCell[];
}

const props = defineProps<Props>();

// The chat agent's recommendation wears its own colour, as the approval record draws it, so it is never read as an
// approval; an approval still awaited stands in the warning colour.
const TONES: Record<ApprovalCell["tone"], string> = {
  given: "text-highlighted",
  recommended: "badge-ink text-info",
  awaiting: "text-warning",
  quiet: "text-muted"
};
</script>
