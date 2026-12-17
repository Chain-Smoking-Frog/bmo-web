<template>
  <!-- A job whose send holds its seat with no progress, or keeps failing the same check over a checkout that did not
       change, said on a line of the row in the warning tone and with a mark of its own, so it is told from a plain wait
       by both and never by colour alone. Like the wait line it has no hover or press of its own and reads the panel's
       clock itself, so a tick redraws this line alone. Its figures stand tabular, its long command wraps inside the
       row, and Korean words break only at spaces (`keep-all`). -->
  <p class="flex min-w-0 items-start gap-1 pt-1 text-sm [word-break:keep-all] break-words text-warning tabular-nums" data-item-job-stuck>
    <UIcon name="i-material-symbols-warning-outline" class="mt-0.5 size-4 shrink-0" />
    <SearchText class="min-w-0 [overflow-wrap:anywhere]" :text="line" :query="query" />
  </p>
</template>

<script setup lang="ts">
import { SearchText } from "#components";
import { jobStuckLine } from "~/domain/todos";
import { useTodoClock } from "~/domain/todo-clock";

import type { TodoItem } from "#shared/types";

interface Props {
  item: TodoItem;
  query: string;
}

const props = defineProps<Props>();
const { t } = useI18n();
const clock = useTodoClock();

const line = computed(() => jobStuckLine(t, props.item, clock.value) ?? "");
</script>
