<template>
  <!-- What the job under way waits for, in the words of the kind the agency answered it by, beside the one thing that
       kind names and how long the wait has stood. Its mark is the pending one and it stands still: only a run under way
       turns a mark of its own, so a job waiting on its own background work is told from one at work by its mark and not
       by colour alone, and the hourglass stays the wait the job marked for itself. The line is a line of the row, with
       no hover or press of its own; the row opens by its title. It reads the panel's clock itself, so a tick redraws
       this line alone. What the line says is cut at three lines, and the times after it stand whole. Where the screen has
       room, each thing the wait stands on comes under it with how far its runner says it has come and when its log last
       grew, its words cut at three lines until unfolded. It stands in the row's quiet tone, as every waiting line of it
       does: what tells it from work going on is its mark, not a colour. The standing time ticks, so its figures
       stand tabular and the line keeps its width as they move. It is bound to the row's own width (`min-w-0`), so a
       long thing's name wraps inside the row rather than running past it. Korean words break only at spaces
       (`keep-all`), so a figure is never parted from its unit nor a word cut in two; a token too long for the row
       still breaks where it must, and it counts for no width of the row's own until it does (`overflow-wrap:anywhere`). -->
  <p class="flex min-w-0 items-start gap-1 pt-1 text-sm [word-break:keep-all] [overflow-wrap:anywhere] text-muted tabular-nums" data-item-job-wait>
    <UIcon name="i-material-symbols-pending-outline" class="mt-0.5 size-4 shrink-0" />
    <span class="flex min-w-0 flex-wrap gap-x-1">
      <SearchText class="line-clamp-3 min-w-0" :text="pieces.lead" :query="query" data-item-job-wait-lead /> <SearchText v-if="pieces.tail !== ''" class="min-w-0" :text="`· ${pieces.tail}`" :query="query" data-item-job-wait-tail />
    </span>
  </p>

  <ul v-if="props.detail && parts.length > 0" class="flex min-w-0 flex-col gap-0.5 ps-5 text-sm text-muted" data-item-job-wait-parts>
    <li v-for="one in parts" :key="one.key" class="flex min-w-0 flex-wrap gap-x-1 tabular-nums">
      <ClampedText :text="one.what" />
      <span v-if="one.detail !== ''" class="text-toned">· {{ one.detail }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { SearchText } from "#components";
import { jobWaitDetail, jobWaitPieces } from "~/domain/todos";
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

const pieces = computed(() => jobWaitPieces(t, props.item, clock.value) ?? { lead: "", tail: "" });
const parts = computed(() => (props.detail ? jobWaitDetail(t, props.item, clock.value) : []));
</script>
