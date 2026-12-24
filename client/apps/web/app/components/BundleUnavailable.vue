<template>
  <!-- The console's own page at a screen a unit brings whose module could not be loaded (docs/web.md, 「Screens a unit
       brings」): under the screen's title, the sentence that says why and the key that reads the module again; once
       it loads, the screen's own route opens at the same address. A module that was read and does not fit this
       console says so, and its key loads the whole page, since an open window holds the parts of the console it
       was loaded from. A reader's own screen says its PC is off instead of that its service is not answering
       (docs/web.md, 「A reader's own screens」). -->
  <div class="flex min-h-0 flex-1 flex-col items-start gap-3 p-4" role="alert" data-screen-unavailable>
    <p class="text-sm text-warning">{{ $t(reason) }}</p>
    <UButton size="sm" color="neutral" variant="subtle" icon="i-material-symbols-refresh" :loading="trying" :label="$t('screens.action.read_screen_again')" @click="tryAgain" />
  </div>
</template>

<script setup lang="ts">
import { openScreen, screenAt, screenUnfit, useConsoleScreens, useScreensReader } from "~/domain/console-screens";

const route = useRoute();
const router = useRouter();
const screens = useConsoleScreens();
const reader = useScreensReader();
const trying = ref(false);
const standing = computed(() => screenAt(screens.value, route.path));
const unfit = computed(() => standing.value !== null && screenUnfit(standing.value));
const reason = computed(() => {
  if (unfit.value) return "screens.error.screen_unfit";

  return standing.value?.personal === undefined ? "screens.error.screen_unreachable" : "screens.error.pc_off";
});

async function tryAgain(): Promise<void> {
  const screen = standing.value;

  if (unfit.value) {
    window.location.reload();

    return;
  }

  if (screen === null || trying.value) return;

  trying.value = true;

  try {
    await openScreen(router, screen, () => reader(route.path));
    await navigateTo(route.fullPath, { replace: true });
  } catch {
    // Still not answering: the page stays, and the key is pressed again.
  } finally {
    trying.value = false;
  }
}
</script>
