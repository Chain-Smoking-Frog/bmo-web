<template>
  <!-- Why this row is not starting, as the agency's last look at its queue read it (its `docs/api.md`, 「queue」):
       a line of the row like the wait above, with no hover or press of its own. Its words are this console's own,
       fixed per reason, so an agency sentence never reaches a screen in another language. -->
  <p class="flex items-start gap-1 pt-1 text-sm break-words text-muted" data-item-standing>
    <UIcon :name="blocking ? 'i-material-symbols-play-disabled-outline' : 'i-material-symbols-hourglass-top'" class="mt-0.5 size-4 shrink-0" />
    <SearchText class="min-w-0" :text="line" :query="query" />
  </p>
</template>

<script setup lang="ts">
import { standingBlocks, standingLine } from "~/domain/queue-standing";

import type { QueueReason } from "#shared/types";

interface Props {
  query: string;
  // The reason the agency's standing gives for the row, whose code is the whole of what is said.
  reason: QueueReason;
}

const props = defineProps<Props>();
const { t } = useI18n();

const line = computed(() => standingLine(t, props.reason) ?? "");
const blocking = computed(() => standingBlocks(props.reason));
</script>
