<template>
  <!-- What the job under way waits for, in the words of the kind the agency answered it by, beside the one thing that
       kind names and how long the wait has stood. Its mark is the pending one and it stands still: only a run under way
       turns a mark of its own, so a job waiting on its own background work is told from one at work by its mark and not
       by colour alone, and the hourglass stays the wait the job marked for itself. The line is a line of the row, with
       no hover or press of its own; the row opens by its title. It reads the panel's clock itself, so a tick redraws
       this line alone. Where the screen has room, each thing the wait stands on comes under it with how far its runner
       says it has come and when its log last grew. It stands in the row's quiet tone, as every waiting line of it
       does: what tells it from work going on is its mark, not a colour. The standing time ticks, so its figures
       stand tabular and the line keeps its width as they move. -->
  <p class="flex items-start gap-1 pt-1 text-sm break-words text-muted tabular-nums" data-item-job-wait>
    <UIcon name="i-material-symbols-pending-outline" class="mt-0.5 size-4 shrink-0" />
    <SearchText class="min-w-0" :text="line" :query="query" />
  </p>

  <ul v-if="props.detail && parts.length > 0" class="flex flex-col gap-0.5 ps-5 text-sm text-muted" data-item-job-wait-parts>
    <li v-for="one in parts" :key="one.key" class="flex min-w-0 flex-wrap gap-x-1 tabular-nums">
      <span class="min-w-0 [overflow-wrap:anywhere]">{{ one.what }}</span>
      <span v-if="one.detail !== ''" class="text-toned">· {{ one.detail }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { SearchText } from "#components";
import { jobWaitDetail, jobWaitLine } from "~/domain/todos";
import { useTodoClock } from "~/domain/todo-clock";

import type { TodoItem } from "#shared/types";

interface Props {
  item: TodoItem;
  query: string;
  // Whether every thing the wait stands on is listed under the line, which is the opened item's room to say.
  detail?: boolean;
}

const props = withDefaults(defineProps<Props>(), { detail: false });
const { t } = useI18n();
const clock = useTodoClock();

const line = computed(() => jobWaitLine(t, props.item, clock.value) ?? "");
const parts = computed(() => (props.detail ? jobWaitDetail(t, props.item, clock.value) : []));
</script>
