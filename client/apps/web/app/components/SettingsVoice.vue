<template>
  <!-- The voice section (docs/web.md, 「Settings」, the voice section): this browser's audio devices, whether the reader's voice is registered for
       the live talk to tell who speaks, the consent text and its own checkbox, the recording of a few sentences, and
       the deletion at any time. -->
  <div class="flex flex-col gap-6" data-voice-print>
    <SettingsAudioDevices :recording="recording" />

    <SkeletonStatus v-if="print === null && failure === ''" class="py-3" :label="$t('voiceprint.message.loading')">
      <SkeletonBar class="block h-4 w-40" />
    </SkeletonStatus>
    <FailedRead v-else-if="print === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />

    <template v-else>
      <SettingsGroup>
        <SettingsRow :label="$t('voiceprint.label.status')" data-voice-status>
          <template #description>
            <span class="text-sm text-muted">{{ statusLine }}</span>
          </template>
          <UButton
            v-if="print.registered"
            color="error"
            variant="subtle"
            icon="i-material-symbols-delete-outline"
            :label="$t('voiceprint.action.delete')"
            :loading="busy === 'delete'"
            :disabled="busy !== '' || recording"
            data-voice-delete
            @click="drop"
          />
        </SettingsRow>
      </SettingsGroup>

      <div class="flex flex-col gap-3">
        <p class="text-sm text-muted whitespace-pre-line" data-voice-consent>{{ $t("voiceprint.message.consent") }}</p>
        <UCheckbox v-model="agreed" :label="$t('voiceprint.label.agree')" :disabled="busy !== '' || recording" data-voice-agree />
      </div>

      <div class="flex flex-col gap-3">
        <p class="text-sm text-muted">{{ $t("voiceprint.message.read_aloud") }}</p>
        <p class="text-sm tabular-nums" aria-live="polite" data-voice-seconds>{{ $t("voiceprint.label.heard_seconds", { seconds: Math.floor(heard) }) }}</p>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <UButton
            v-if="!recording"
            color="neutral"
            variant="subtle"
            icon="i-material-symbols-mic-outline"
            :label="$t('voiceprint.action.record')"
            :disabled="!agreed || busy !== ''"
            :loading="busy === 'open'"
            data-voice-record
            @click="start"
          />
          <template v-else>
            <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" data-voice-cancel @click="cancel" />
            <UButton
              color="primary"
              icon="i-material-symbols-check"
              :label="$t('voiceprint.action.save')"
              :disabled="heard < ENROL_ENOUGH_SECONDS"
              :loading="busy === 'save'"
              data-voice-save
              @click="save"
            />
          </template>
        </div>
      </div>
      <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-voice-failure>{{ failure }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import { VOICE_CONSENT_VERSION } from "#shared/voiceprint";
import { appUrl } from "~/domain/urls";
import { ENROL_ENOUGH_SECONDS, recordVoice } from "~/domain/voiceprint";

import type { VoicePrint } from "#shared/types";
import type { VoiceRecording } from "~/domain/voiceprint";

const { t } = useI18n();

const print = ref<VoicePrint | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref<"" | "open" | "save" | "delete">("");
const agreed = ref(false);
const recording = ref(false);
const heard = ref(0);
let open: VoiceRecording | null = null;

const statusLine = computed<string>(() =>
  print.value?.registered === true && print.value.consentedAt !== null
    ? t("voiceprint.message.registered", { when: formatStamp(toUnixSeconds(print.value.consentedAt)) })
    : t("voiceprint.message.not_registered")
);

async function read(): Promise<void> {
  reading.value = true;

  try {
    print.value = await $fetch<VoicePrint>("/api/account/voiceprint");
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

async function start(): Promise<void> {
  busy.value = "open";
  failure.value = "";
  heard.value = 0;

  try {
    open = await recordVoice(appUrl("/live-talk/"), (seconds) => (heard.value = seconds), () => void save());
    recording.value = true;
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.microphone"));
  } finally {
    busy.value = "";
  }
}

function cancel(): void {
  open?.cancel();
  open = null;
  recording.value = false;
  heard.value = 0;
}

async function save(): Promise<void> {
  const taken = open;

  if (taken === null || busy.value === "save") return;

  busy.value = "save";
  failure.value = "";

  try {
    const wav = await taken.finish();

    open = null;
    recording.value = false;
    print.value = await $fetch<VoicePrint>("/api/account/voiceprint", {
      method: "PUT",
      query: { consent: VOICE_CONSENT_VERSION },
      headers: { "content-type": "audio/wav" },
      body: wav
    });
    agreed.value = false;
    heard.value = 0;
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.save_failed"));
  } finally {
    busy.value = "";
  }
}

async function drop(): Promise<void> {
  busy.value = "delete";
  failure.value = "";

  try {
    print.value = await $fetch<VoicePrint>("/api/account/voiceprint", { method: "DELETE" });
  } catch (error) {
    failure.value = failureText(error, t("voiceprint.error.delete_failed"));
  } finally {
    busy.value = "";
  }
}

onMounted(() => void read());
onBeforeUnmount(cancel);
</script>
