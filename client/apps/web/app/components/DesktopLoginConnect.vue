<template>
  <!-- In the desktop app's window alone (docs/web.md, 「Access」, the login screen): this PC's connection code where the
       app is pairing, read off the window's title, and the ways on from a sign-in the PC's person cannot pass — this
       PC connected again, or another server. -->
  <div v-if="app !== null" class="flex flex-col gap-3 border-t border-default pt-4" data-login-desktop>
    <div v-if="code !== null" class="flex flex-col gap-1" data-login-pc-code>
      <p class="text-sm text-muted">{{ $t("desktop.label.pc_code") }}</p>
      <p class="font-mono text-2xl font-semibold tracking-widest text-highlighted" data-login-pc-code-value>{{ code }}</p>
      <p class="break-keep text-sm text-muted">{{ $t("desktop.message.pc_code") }}</p>
    </div>

    <form v-if="changing" class="flex flex-col gap-2" data-login-server-form @submit.prevent="void changeServer()">
      <UFormField :label="$t('desktop.label.server_address')" name="server" :help="$t('desktop.message.server_change')">
        <UInput v-model="address" class="w-full font-mono" autocomplete="url" spellcheck="false" data-login-server-address />
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="changing = false" />
        <UButton type="submit" :label="$t('desktop.action.change_server')" :loading="busy" :disabled="busy || address.trim() === ''" data-login-server-change />
      </div>
    </form>
    <div v-else class="flex flex-wrap justify-end gap-2">
      <UButton color="neutral" variant="ghost" :label="$t('desktop.title.server')" data-login-server @click="void openServer()" />
      <UButton color="neutral" variant="outline" icon="i-material-symbols-sync" :label="$t('desktop.action.reconnect')" :loading="busy" data-login-reconnect @click="void reconnect()" />
    </div>

    <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-login-desktop-failure>{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { changeDesktopServer, pairingCodeIn, readDesktopSettings, reconnectDesktop, useDesktopApp, windowFrame } from "~/domain/desktop-app";

// How often the window's title is read again: the app changes it as a pairing opens and ends.
const TITLE_EVERY_MS = 2_000;

const { t } = useI18n();
const app = useDesktopApp();
const confirm = useConfirm();
const code = ref<string | null>(null);
const changing = ref(false);
const address = ref("");
const busy = ref(false);
const failure = ref("");
let timer: ReturnType<typeof setInterval> | undefined;

async function readCode(): Promise<void> {
  try {
    code.value = pairingCodeIn(await windowFrame.title());
  } catch {
    // A title the window does not answer leaves the last one read.
  }
}

// The title read while the page stands in the app, from the moment the bridge has answered.
watch(
  app,
  (inApp) => {
    if (inApp === null || timer !== undefined) return;
    void readCode();
    timer = setInterval(() => void readCode(), TITLE_EVERY_MS);
  },
  { immediate: true }
);
onBeforeUnmount(() => {
  if (timer !== undefined) clearInterval(timer);
});

async function reconnect(): Promise<void> {
  const taken = await confirm({ title: t("desktop.message.reconnect_ask"), effect: t("desktop.message.reconnect_effect"), confirm: t("desktop.action.reconnect") });

  if (!taken) return;

  busy.value = true;
  failure.value = "";
  try {
    await reconnectDesktop();
  } catch {
    // The one refusal an app gives here is not having the command at all: one from before it was offered.
    failure.value = t("desktop.error.reconnect_unsupported");
  } finally {
    busy.value = false;
  }
}

async function openServer(): Promise<void> {
  failure.value = "";
  try {
    address.value = (await readDesktopSettings()).consoleUrl ?? "";
  } catch {
    address.value = "";
  }
  changing.value = true;
}

async function changeServer(): Promise<void> {
  busy.value = true;
  failure.value = "";
  try {
    await changeDesktopServer(address.value.trim());
    changing.value = false;
  } catch (error) {
    // The app says why in the person's words; anything else is the change's own sentence.
    failure.value = typeof error === "string" ? error : failureText(error, t("desktop.error.change_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
