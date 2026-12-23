<template>
  <!-- In the desktop app's window alone (docs/web.md, 「Access」, the login screen): the ways on from a sign-in the PC's
       person cannot pass — another server. Signing in here connects the PC itself. -->
  <div v-if="app !== null" class="flex flex-col gap-3 border-t border-default pt-4" data-login-desktop>
    <form v-if="changing" class="flex flex-col gap-2" data-login-server-form @submit.prevent="void changeServer()">
      <UFormField required :label="$t('desktop.label.server_address')" name="server" :help="$t('desktop.message.server_change')">
        <UInput v-model="address" class="w-full font-mono" autocomplete="url" spellcheck="false" data-login-server-address />
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="changing = false" />
        <UButton type="submit" :label="$t('desktop.action.change_server')" :loading="busy" :disabled="busy || address.trim() === ''" data-login-server-change />
      </div>
    </form>
    <div v-else class="flex flex-wrap justify-end gap-2">
      <UButton color="neutral" variant="ghost" :label="$t('desktop.title.server')" data-login-server @click="void openServer()" />
    </div>

    <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-login-desktop-failure>{{ failure }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { changeDesktopServer, readDesktopSettings, useDesktopApp } from "~/domain/desktop-app";

const { t } = useI18n();
const app = useDesktopApp();
const changing = ref(false);
const address = ref("");
const busy = ref(false);
const failure = ref("");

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
