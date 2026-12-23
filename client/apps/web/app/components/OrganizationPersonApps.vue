<template>
  <!-- The organisation screen's apps tab with the reader's own node chosen (docs/web.md, 「System and organisation」, the apps
       tab): the apps, tools and skills offered to the reader, an app's row saying where its state comes from, with its
       switch, which stands open only where the reader's own word decides the app; a word of their own is taken back by
       the row's own button, and an app a link above them switched on or locks stands with its switch disabled and the
       line naming the link that decided it. -->
  <PlatformItemList path="/api/account/platform-items" :switches="rows" :failure="failure" :reading="reading" :state-words="stateWords" :app-icon="iconOf" @retry="read()">
    <template #state="{ row, query }">
      <SearchText class="text-sm text-muted" :text="ownAppLine(t, row)" :query="query" data-app-state />
    </template>

    <template #controls="{ row }">
      <IconButton
        size="sm"
        icon="i-material-symbols-restart-alt"
        :label="$t('apps.action.follow')"
        :disabled="saving !== null || row.own === null || row.decided !== null"
        data-app-follow
        @click="change(row, null)"
      />
      <USwitch
        :model-value="row.on"
        :aria-label="appTitle(row)"
        :loading="saving === row.app"
        :disabled="saving !== null || row.decided !== null"
        data-app-switch
        @update:model-value="(on: boolean) => change(row, on)"
      />
    </template>

    <template #below="{ row }">
      <p v-if="refusals[row.app]" role="alert" class="pb-3 text-sm text-error">{{ refusals[row.app] }}</p>
    </template>
  </PlatformItemList>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { APP_ICON, appTitle, ownAppLine } from "~/domain/apps";

import type { OwnApp } from "#shared/apps";

const { t } = useI18n();

const rows = ref<OwnApp[] | null>(null);
const failure = ref("");
const reading = ref(false);
const saving = ref<string | null>(null);
const refusals = ref<Record<string, string>>({});

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    rows.value = await $fetch<OwnApp[]>("/api/account/apps");
  } catch (error) {
    rows.value = null;
    failure.value = failureText(error, t("apps.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());

const stateWords = (row: OwnApp): string[] => [ownAppLine(t, row)];
const iconOf = (row: OwnApp): string => row.icon ?? APP_ICON;

// The reader's own word written as the switch is turned, null taking it back, and the rows read again; a refusal is
// said under the row, which goes back to what stood.
async function change(row: OwnApp, on: boolean | null): Promise<void> {
  saving.value = row.app;
  refusals.value = { ...refusals.value, [row.app]: "" };

  try {
    const path: string = `/api/account/apps/${row.app}`;

    await $fetch(path, { method: "PUT", body: { on } });
  } catch (error) {
    refusals.value = { ...refusals.value, [row.app]: failureText(error, t("apps.error.failed")) };
  } finally {
    await read();
    saving.value = null;
  }
}
</script>
