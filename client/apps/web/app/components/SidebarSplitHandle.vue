<template>
  <!-- The shell sidebar's edge as the shared splitter (bmo-ui's `docs/components.md`, "Parting two regions"):
       the library's sidebar keeps the width and its fold, and this handle hands it the press while holding the
       pointer and keeping every frame from taking it, so the width follows the pointer over a frame too and the
       drag ends wherever the button is let go. The handle draws the one line between the sidebar and the page,
       so the sidebar draws no border of its own there. A phone holds the sidebar in a drawer, with no edge. -->
  <SplitHandle
    class="hidden lg:block"
    :label="$t('app.aria.sidebar_width')"
    @mousedown="props.onMouseDown"
    @touchstart="props.onTouchStart"
    @dblclick="props.onDoubleClick"
    @nudge="step"
  />
</template>

<script setup lang="ts">
// What the library's sidebar hands its resize handle: the starts of a mouse drag and a touch drag it measures
// itself, and the double press that sets the opening width again.
const props = defineProps<{
  onMouseDown: (event: MouseEvent) => void;
  onTouchStart: (event: TouchEvent) => void;
  onDoubleClick: (event: MouseEvent) => void;
}>();

// An arrow press moves the edge one step. The library's sidebar takes a width only from a drag it measures
// on the document, so the step is handed to it as a drag of that length, begun and ended at once.
function step(by: number): void {
  props.onMouseDown(new MouseEvent("mousedown", { clientX: 0 }));
  document.dispatchEvent(new MouseEvent("mousemove", { clientX: by }));
  document.dispatchEvent(new MouseEvent("mouseup"));
}
</script>
