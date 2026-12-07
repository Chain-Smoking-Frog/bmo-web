<template>
  <!-- The update the desktop app keeps, offered in its window's title bar as soon as the app has downloaded and
       checked it (docs/web.md, 「The desktop app's window」): pressed, the app installs it now and starts again on it,
       its window shown. Nothing is drawn in a browser, while the app keeps none, nor by an app too old to say. Below
       the phone's breakpoint the icon stands alone, its words kept for the screen reader and said first in the
       tooltip; spread, the tooltip says only what the press does. -->
  <UTooltip v-if="version">
    <template #content>
      <span class="sm:hidden" data-desktop-update-folded>{{ label }}: </span>{{ $t("desktop.message.update_install", { version }) }}
    </template>
    <UButton
      class="shrink-0"
      icon="i-material-symbols-system-update-alt"
      color="primary"
      variant="soft"
      :size="props.size"
      :loading="installing"
      :disabled="installing"
      :label="label"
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
// keeping it, and at once when the window is brought to the front.
const READ_EVERY_MS = 5000;

const app = useDesktopApp();
const version = ref<string | null>(null);
const installing = ref(false);
const { t } = useI18n();
const label = computed(() => (installing.value ? t("desktop.action.updating") : t("desktop.action.update_available")));
let reading: ReturnType<typeof setInterval> | null = null;

// Read on while an install is under way: an install the app dropped, its file no longer verifying, leaves nothing kept,
// and the offer is given back rather than left updating.
async function read(): Promise<void> {
  try {
    version.value = (await readDesktopUpdate()).version ?? null;
  } catch {
    // An app too old to offer its update, or one that does not answer, offers none.
    version.value = null;
  }
  if (version.value === null) installing.value = false;
}

// The app answers before it stops what it runs, installs and starts again, and the page ends with it; a refusal means
// nothing is kept after all or the app is busy, so the bar shows what the app keeps now.
async function install(): Promise<void> {
  installing.value = true;
  try {
    await installDesktopUpdate();
  } catch {
    installing.value = false;
    await read();
  }
}

function readNow(): void {
  void read();
}

function stopReading(): void {
  if (reading !== null) clearInterval(reading);
  reading = null;
  window.removeEventListener("focus", readNow);
}

watch(() => app.value !== null, (inApp) => {
  if (import.meta.server) return;
  stopReading();
  if (!inApp) return;
  readNow();
  reading = setInterval(readNow, READ_EVERY_MS);
  window.addEventListener("focus", readNow);
}, { immediate: true });

onBeforeUnmount(stopReading);
</script>
