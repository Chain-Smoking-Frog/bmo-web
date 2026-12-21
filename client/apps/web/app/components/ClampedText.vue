<template>
  <!-- A long text cut at three lines, unfolded and folded by the press under it, which stands only where the lines
       cut something. Cut, it fades at its foot. -->
  <span class="flex min-w-0 flex-col items-start">
    <span ref="words" class="max-w-full [overflow-wrap:anywhere]" :class="open ? '' : ['line-clamp-3', cut ? '[mask-image:linear-gradient(to_bottom,black_60%,transparent)]' : '']" data-clamped-words>{{ props.text }}</span>
    <UButton v-if="cut || open" size="sm" color="neutral" variant="link" class="p-0" :label="$t(open ? 'common.action.collapse' : 'common.action.expand')" :aria-expanded="open" data-clamped-toggle @click="open = !open" />
  </span>
</template>

<script setup lang="ts">
const props = defineProps<{ text: string }>();

const words = useTemplateRef<HTMLElement>("words");
const open = ref(false);
const cut = ref(false);
let resized: ResizeObserver | null = null;

// Measured only while clamped, so the press that folds it again stays while it stands unfolded.
function measure(): void {
  const element = words.value;

  if (element !== null && !open.value) cut.value = element.scrollHeight > element.clientHeight;
}

onMounted(() => {
  resized = new ResizeObserver(measure);
  resized.observe(words.value!);
});
onUpdated(measure);
onBeforeUnmount(() => resized?.disconnect());
</script>
