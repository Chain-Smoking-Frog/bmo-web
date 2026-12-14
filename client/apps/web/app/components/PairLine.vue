<template>
  <!-- A record's fields on one wrapping line, each name beside its value with no box round either, the way the modal
       head's wait and stop lines are written. It takes the rows and the slots a name and value list takes, so a screen
       stands the same fields either way; a row's muted line stands in its value's tooltip, since the line holds values
       alone. -->
  <dl class="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1 text-sm">
    <div v-for="row in props.rows" :key="row.key" class="flex min-w-0 items-center gap-2">
      <dt class="shrink-0 text-muted">{{ row.label }}</dt>
      <!-- What a value holds may act on a tap, so a finger rests on it to read the note. -->
      <HintTip as="dd" :text="row.under" :disabled="row.under === undefined" press class="min-w-0 break-words" :data-pair="row.key">
        <slot :name="row.key">
          <span class="text-highlighted">{{ row.value }}</span>
        </slot>
      </HintTip>
    </div>
  </dl>
</template>

<script setup lang="ts">
import type { PairRow } from "~/domain/pair-rows";

interface Props {
  rows: readonly PairRow[];
}

const props = defineProps<Props>();
</script>
