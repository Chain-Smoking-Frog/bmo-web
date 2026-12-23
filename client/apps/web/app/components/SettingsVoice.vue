<template>
  <!-- The voice section (docs/web.md, 「Settings」, the voice section): this browser's audio devices and the voices saved
       for the reader from their live talks, each deleted once asked. -->
  <div class="flex flex-col gap-6" data-voice-print>
    <DialogTabs v-model="tab" :tabs="tabs" :aria-label="$t('common.aria.dialog_tabs')" reading flush>
      <template #audio>
        <SettingsAudioDevices />
      </template>
      <template #voices>
    <SettingsGroup data-voice-list>
      <ContentSkeleton v-if="voices === null && failure === ''" :rows="1" list-class="flex flex-col" :label="$t('voiceprint.message.loading')">
        <div class="flex items-center gap-4 py-3">
          <div class="flex grow flex-col">
            <SkeletonLine width="w-24" />
            <SkeletonLine width="w-40" />
          </div>
          <SkeletonBar class="h-8 w-8 shrink-0 rounded-md" />
        </div>
      </ContentSkeleton>
      <FailedRead v-else-if="voices === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />
      <template v-else>
        <SettingsList :rows="voices" :columns="columns" :row-key="(one: VoicePrint) => one.key" :fields="fields" :empty="$t('voiceprint.message.none')" :loading-label="$t('voiceprint.message.loading')">
          <template #title="{ row }"><span data-voice-row>{{ row.name }}</span></template>
          <template #sub="{ row }">{{ descriptionOf(row) }}</template>
          <template #name-cell="{ row, query }"><SearchText data-voice-row :text="row.original.name" :query="query" /></template>
          <template #actions="{ row }">
            <IconButton size="sm" icon="i-material-symbols-delete-outline" color="error" :label="$t('voiceprint.action.delete')" :loading="dropping === row.key" :disabled="dropping !== ''" data-voice-delete @click="void drop(row)" />
          </template>
        </SettingsList>
        <p v-if="failure !== ''" role="alert" class="break-words py-3 text-sm text-error" data-voice-failure>{{ failure }}</p>
      </template>
    </SettingsGroup>
      </template>
    </DialogTabs>
  </div>
</template>

<script setup lang="ts">
import { useConfirm } from "~/domain/confirm";
import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import type { VoicePrint } from "#shared/types";

const { t, locale } = useI18n();
const confirm = useConfirm();

const voices = ref<VoicePrint[] | null>(null);
const failure = ref("");
const reading = ref(false);
// The key of the voice being deleted.
const dropping = ref("");

const tab = ref("audio");
const tabs = computed(() => [
  { value: "audio", label: t("settings.label.tab_audio") },
  { value: "voices", label: t("settings.label.tab_voices") }
]);

function descriptionOf(voice: VoicePrint): string {
  return t("voiceprint.message.saved", {
    seconds: Math.round(voice.seconds).toLocaleString(locale.value),
    when: formatStamp(toUnixSeconds(voice.consentedAt))
  });
}

async function read(): Promise<void> {
  reading.value = true;

  try {
    voices.value = await $fetch<VoicePrint[]>("/api/account/voiceprint");
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

async function drop(voice: VoicePrint): Promise<void> {
  if (!(await confirm({ title: t("voiceprint.message.delete_ask"), item: voice.name, confirm: t("common.action.delete") }))) return;

  dropping.value = voice.key;
  failure.value = "";

  try {
    voices.value = await $fetch<VoicePrint[]>("/api/account/voiceprint", { method: "DELETE", query: { key: voice.key } });
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.delete_failed"));
  } finally {
    dropping.value = "";
  }
}

onMounted(() => void read());

const columns = computed<SettingsColumn<VoicePrint>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 200 },
  { id: "saved", header: t("common.label.description"), accessorFn: descriptionOf, ceiling: 360 }
]);
const fields = (voice: VoicePrint): SearchField[] => [{ label: "", text: voice.name, shown: true }];
</script>
