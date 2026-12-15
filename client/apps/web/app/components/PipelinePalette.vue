<!-- The kinds of node a pipeline is drawn with (docs/web.md, 「Pipeline screen」): a press on one adds it, and on a wide
     screen it is also dragged onto the canvas. -->
<template>
  <div class="flex min-w-0 flex-col gap-2" data-pipeline-palette-list>
    <button
      v-for="kind in KINDS"
      :key="kind"
      type="button"
      draggable="true"
      class="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md bg-elevated px-3 text-start text-sm text-highlighted hover:bg-accented active:bg-accented"
      :data-palette-kind="kind"
      @click="emit('add', kind)"
      @dragstart="dragged($event, kind)"
    >
      <UIcon :name="KIND_ICON[kind]" class="size-5 shrink-0 text-muted" />
      <span class="min-w-0 truncate">{{ $t(KIND_LABEL[kind]) }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { KINDS, KIND_ICON, KIND_LABEL } from "~/domain/pipeline-words";

import type { PipelineNodeKind } from "#shared/agency";

/** What a drag from the palette carries: the kind of node dropped. */
const DRAG_KIND = "application/x-pipeline-kind";

const emit = defineEmits<{ add: [kind: PipelineNodeKind] }>();

function dragged(event: DragEvent, kind: PipelineNodeKind): void {
  event.dataTransfer?.setData(DRAG_KIND, kind);
  if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = "copy";
}
</script>
