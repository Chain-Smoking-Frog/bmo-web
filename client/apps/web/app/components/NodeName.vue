<template>
  <!-- A node's name at the foot of its own screen, the administrator's (docs/web.md, 「Monitor screen」): the name it is
       shown by, and the button that opens the change. -->
  <section class="flex flex-col gap-3 border-t border-default pt-6" :aria-label="$t('hardware.title.name')" data-node-name-section>
    <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <h2 class="text-sm font-medium text-highlighted">{{ $t("hardware.title.name") }}</h2>
        <p class="break-words text-sm text-muted" data-node-name-now>{{ props.node.label }}</p>
      </div>
      <UButton color="neutral" variant="outline" :label="$t('hardware.action.name_edit')" data-node-name-edit @click="editing = true" />
    </div>

    <NodeNameDialog v-model:open="editing" :node="props.node" @saved="(node: MonitorNode) => emit('saved', node)" />
  </section>
</template>

<script setup lang="ts">
import type { MonitorNode } from "#shared/types";

const props = defineProps<{ node: MonitorNode }>();
const emit = defineEmits<{ saved: [node: MonitorNode] }>();

const editing = ref(false);
</script>
