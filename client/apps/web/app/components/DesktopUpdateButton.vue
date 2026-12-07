<template>
  <!-- The update the desktop app keeps, offered in its window's title bar as soon as the app has downloaded and
       checked it (docs/web.md, 「The desktop app's window」): pressed, the app installs it now and starts again on it,
       its window shown. Nothing is drawn in a browser, while the app keeps none, nor by an app too old to say. Below
       the phone's breakpoint the icon stands alone, its words kept for the screen reader and the tooltip. -->
  <UTooltip v-if="version" :text="$t('desktop.message.update_install', { version })">
    <UButton
      class="shrink-0"
      icon="i-material-symbols-system-update-alt"
      color="primary"
      variant="soft"
      :size="props.size"
      :loading="installing"
      :disabled="installing"
      :label="installing ? $t('desktop.action.updating') : $t('desktop.action.update_available')"
      :ui="{ label: 'max-sm:sr-only' }"
      data-desktop-update
      @click="void install()"
    />
  </UTooltip>
</template>

<script setup lang="ts">
import { installDesktopUpdate, readDesktopUpdate, useDesktopApp } from "~/domain/desktop-app";

import type { ButtonProps } from "@nuxt/ui";

interface Props {
  size?: ButtonProps["size"];
}

const props = withDefaults(defineProps<Props>(), { size: undefined });

// How often the app is asked again while the console stands in it: an update shows within this long of the app
// keeping it.
const READ_EVERY_MS = 5000;

const app = useDesktopApp();
const version = ref<string | null>(null);
const installing = ref(false);
let reading: ReturnType<typeof setInterval> | null = null;

async function read(): Promise<void> {
  if (installing.value) return;
  try {
    version.value = (await readDesktopUpdate()).version ?? null;
  } catch {
    // An app too old to offer its update, or one that does not answer, offers none.
    version.value = null;
  }
}

// The app answers before it stops what it runs, installs and starts again, and the page ends with it; a refusal means
// nothing is kept after all, so the bar shows what the app keeps now.
async function install(): Promise<void> {
  installing.value = true;
  try {
    await installDesktopUpdate();
  } catch {
    installing.value = false;
    await read();
  }
}

function stopReading(): void {
  if (reading !== null) clearInterval(reading);
  reading = null;
}

watch(() => app.value !== null, (inApp) => {
  stopReading();
  if (!inApp) return;
  void read();
  reading = setInterval(() => void read(), READ_EVERY_MS);
}, { immediate: true });

onBeforeUnmount(stopReading);
</script>
