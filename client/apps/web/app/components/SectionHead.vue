<template>
  <!-- A section's heading on a page of several (docs/web.md, 「System and organisation」): its name, and its own add at
       the heading's right end where it has one, the row's grey icon at every width. -->
  <div class="flex min-h-8 min-w-0 items-center gap-2" data-section-head>
    <h3 class="min-w-0 flex-1 truncate text-base font-semibold text-highlighted">{{ props.label }}</h3>
    <IconButton v-if="props.add !== null" size="sm" :icon="TAB_ADD_ICON" :label="props.add.label" :disabled="props.add.disabled" data-section-add @click="props.add.open()" />
  </div>
</template>

<script setup lang="ts">
import { TAB_ADD_ICON } from "~/domain/tab-create";

import type { SectionAdd } from "~/domain/tab-create";

const props = defineProps<{ label: string; add: SectionAdd | null }>();
</script>
