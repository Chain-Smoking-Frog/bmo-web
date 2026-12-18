<template>
  <!-- Another window on the console, opened by the app this console runs in (docs/web.md, 「The desktop app's
       window」): pressed, the app opens a window on the console's first screen, signed in as this one is, to be read
       beside it. Drawn where the app says it opens one and on every platform alike, the system's own buttons being
       no reason for it to go; an app too old to say draws nothing. Below the phone's breakpoint the bar's set is
       full, so the button is hidden and its shortcut and the app's tray are the way in. -->
  <span v-if="drawn" class="contents max-sm:hidden">
    <IconButton
      class="shrink-0"
      icon="i-material-symbols-open-in-new"
      :label="$t('desktop.action.new_window')"
      :kbds="keys"
      data-desktop-new-window
      @click="void open()"
    />
  </span>
</template>

<script setup lang="ts">
import { desktopNewWindowKeys, openDesktopWindow, useDesktopApp } from "~/domain/desktop-app";

const app = useDesktopApp();
const drawn = computed(() => app.value?.newWindow === true);
const keys = computed(() => (app.value === null ? undefined : desktopNewWindowKeys(app.value.windowControls)));

function open(): void {
  void openDesktopWindow();
}
</script>
