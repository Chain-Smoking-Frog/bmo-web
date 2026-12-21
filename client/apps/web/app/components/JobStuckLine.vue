<template>
  <!-- A job whose send holds its seat with no progress, or keeps failing the same check over a checkout that did not
       change, said on a line of the row in the warning tone and with a mark of its own, so it is told from a plain wait
       by both and never by colour alone. Like the wait line it has no hover or press of its own and reads the panel's
       clock itself, so a tick redraws this line alone. Its figures stand tabular, its long command wraps inside the
       row and is cut at three lines, unfolded in the opened item alone, and Korean words break only at spaces (`keep-all`). -->
  <p class="flex min-w-0 items-start gap-1 pt-1 text-sm [word-break:keep-all] break-words text-warning tabular-nums" data-item-job-stuck>
    <UIcon name="i-material-symbols-warning-outline" class="mt-0.5 size-4 shrink-0" />
    <span class="flex min-w-0 flex-wrap gap-x-1 [overflow-wrap:anywhere]">
      <ClampedText v-if="props.detail" :text="pieces.lead" data-item-job-stuck-lead />
      <SearchText v-else class="line-clamp-3 min-w-0" :text="pieces.lead" :query="query" data-item-job-stuck-lead /> <SearchText v-if="pieces.tail !== ''" class="min-w-0" :text="`· ${pieces.tail}`" :query="query" data-item-job-stuck-tail />
    </span>
  </p>
</template>

<script setup lang="ts">
import { SearchText } from "#components";
import { jobStuckPieces } from "~/domain/todos";
import { useTodoClock } from "~/domain/todo-clock";

import type { TodoItem } from "#shared/types";

interface Props {
  item: TodoItem;
  query: string;
  // Whether the cut command unfolds in place, which is the opened item's room to do.
  detail?: boolean;
}

const props = withDefaults(defineProps<Props>(), { detail: false });
const { t } = useI18n();
const clock = useTodoClock();

const pieces = computed(() => jobStuckPieces(t, props.item, clock.value) ?? { lead: "", tail: "" });
</script>
