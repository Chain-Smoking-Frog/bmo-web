<template>
  <!-- The voice section (docs/web.md, 「Settings」, the voice section): this browser's audio devices and the voices saved
       for the reader from their live talks, each deleted after a step of its own row. -->
  <div class="flex flex-col gap-6" data-voice-print>
    <SettingsAudioDevices />

    <SettingsGroup :title="$t('voiceprint.label.saved')" data-voice-list>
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
        <EmptyState v-if="voices.length === 0" :text="$t('voiceprint.message.none')" />
        <SettingsRow v-for="voice in voices" :key="voice.key" :label="voice.name" :description="descriptionOf(voice)" data-voice-row>
          <template v-if="asked === voice.key">
            <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="dropping" data-voice-keep @click="turn('', $event, '[data-voice-delete]')" />
            <UButton color="error" :label="$t('common.action.delete')" :loading="dropping" data-voice-confirm @click="drop(voice.key)" />
          </template>
          <IconButton v-else icon="i-material-symbols-delete-outline" color="error" :label="$t('voiceprint.action.delete')" :disabled="dropping" data-voice-delete @click="turn(voice.key, $event, '[data-voice-keep]')" />
        </SettingsRow>
        <p v-if="failure !== ''" role="alert" class="break-words py-3 text-sm text-error" data-voice-failure>{{ failure }}</p>
      </template>
    </SettingsGroup>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import type { VoicePrint } from "#shared/types";

const { t, locale } = useI18n();

const voices = ref<VoicePrint[] | null>(null);
const failure = ref("");
const reading = ref(false);
// The voice whose row asks whether to delete it.
const asked = ref("");
const dropping = ref(false);

function descriptionOf(voice: VoicePrint): string {
  if (asked.value === voice.key) return t("voiceprint.message.delete_ask");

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

// The pressed button leaves the row as its step turns, so the focus goes to what took its place.
async function turn(key: string, event: MouseEvent, next: string): Promise<void> {
  const row = (event.currentTarget as HTMLElement).closest("[data-voice-row]");

  asked.value = key;
  await nextTick();
  row?.querySelector<HTMLElement>(next)?.focus();
}

async function drop(key: string): Promise<void> {
  dropping.value = true;
  failure.value = "";

  try {
    voices.value = await $fetch<VoicePrint[]>("/api/account/voiceprint", { method: "DELETE", query: { key } });
    asked.value = "";
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.delete_failed"));
  } finally {
    dropping.value = false;
  }
}

onMounted(() => void read());
</script>
