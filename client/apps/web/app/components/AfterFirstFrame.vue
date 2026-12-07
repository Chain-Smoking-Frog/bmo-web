<template>
  <slot v-if="drawn" />
</template>

<script setup lang="ts">
// A heavy body held back one painted frame (docs/web.md, 「The side panel」): a part built after the page stands, a
// side drawer's body above all, draws what stands around it first and its slot in the task after that frame, so the
// drawer's slide, which the compositor runs on its own, starts at the press rather than once the whole body is built.
// Drawn on the server or while the page hydrates, the slot stands at once, as the server drew it.
const drawn = ref(import.meta.server || useNuxtApp().isHydrating);
let frame = 0;
let after: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  if (drawn.value) return;

  // The frame's callback runs before that frame is painted; the task it queues runs after.
  frame = requestAnimationFrame(() => {
    after = setTimeout(() => {
      drawn.value = true;
    });
  });
});

onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  clearTimeout(after);
});
</script>
