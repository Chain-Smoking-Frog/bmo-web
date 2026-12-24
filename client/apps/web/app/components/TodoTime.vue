<template>
  <!-- How long the work took, under the account of it. -->
  <div v-if="time !== null" class="mt-2 flex flex-col gap-2">
    <p class="text-sm tabular-nums text-muted">
      {{ time.total }}<template v-if="time.attempts !== null"> · {{ time.attempts }}</template><template v-for="part in split" :key="part"> · {{ part }}</template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { timeSplit } from "~/domain/stage-figures";
import { todoTimeline } from "~/domain/todos";

import type { ItemFigures, TodoItem } from "#shared/types";

interface Props {
  item: TodoItem;
  // The figures over every run of the item, whose time worked and waited the total line carries.
  figures?: ItemFigures | null;
}

const props = defineProps<Props>();
const { t } = useI18n();

const split = computed(() => timeSplit(t, props.figures?.total.seconds ?? null, props.figures?.waited ?? null));
const time = computed(() => todoTimeline(t, props.item));
</script>
