<template>
  <!-- A long paste standing in the words as one piece: dragged to another place in the words by its body, taken out
       by its button, Backspace or Delete (docs/web.md, the room screen's input box). -->
  <NodeViewWrapper as="span" data-paste-chip data-drag-handle class="mx-0.5 inline-flex max-w-full cursor-grab align-middle">
    <UChatAttachment
      v-if="label !== null"
      as="span"
      :name="label.head"
      :description="label.size"
      icon="i-material-symbols-content-paste"
      size="sm"
      removable
      class="max-w-72"
      @remove="deleteNode"
    />
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { nodeViewProps, NodeViewWrapper } from "@tiptap/vue-3";

import { pastedLabel } from "~/domain/pasted";

import type { PastedText } from "~/domain/pasted";

const props = defineProps(nodeViewProps);

const { t } = useI18n();

const label = computed(() => {
  const held = props.extension.options.held as () => readonly PastedText[];
  const entry = held().find((one) => one.key === props.node.attrs.key);

  return entry === undefined ? null : pastedLabel(t, entry);
});
</script>
