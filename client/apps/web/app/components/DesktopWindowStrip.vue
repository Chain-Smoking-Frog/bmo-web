<template>
  <!-- The desktop app's window bar over a page with no shell (docs/web.md, 「The desktop app's window」): laid over
       the page's top edge, the console's name at its left, the update the app keeps and the window's controls at its
       right, the controls where the console draws them, room kept at its left where the system's own stand, the whole
       bar the window's drag region. -->
  <div
    class="fixed inset-x-0 top-0 z-50 flex h-10 items-center gap-2 pe-1 ps-4 bmo-window-inset"
    data-tauri-drag-region="deep"
    data-window-strip
  >
    <span class="min-w-0 flex-1 truncate text-sm text-muted" data-window-title>{{ consoleName($t) }}</span>
    <DesktopUpdateButton size="sm" />
    <DesktopWindowControls size="sm" />
  </div>
</template>

<script setup lang="ts">
import { consoleName } from "#shared/agent-names";
</script>
