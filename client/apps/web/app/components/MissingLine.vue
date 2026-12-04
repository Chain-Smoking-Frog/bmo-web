<template>
  <p v-if="lines.length > 0" :id="id" class="min-w-0 flex-1 basis-40 whitespace-pre-line text-sm text-muted" aria-live="polite" data-missing-line>{{ lines.join("\n") }}</p>
</template>

<script setup lang="ts">
// What a dialog's action still waits for while its button is off, a line each in the quiet colour, standing first in
// the dialog's foot so it sits beside the button, or right over it where the width runs out (docs/web.md, 「What a
// shut button waits for」). The button names it by `id` as its description.
interface Props {
  // Each thing still missing, in the pack's plain words; none leaves nothing drawn.
  lines: string[];
  // The id the action button names in its aria-describedby while a line stands.
  id: string;
}

defineProps<Props>();
</script>
