<template>
  <!-- This browser's microphone, speaker and input sensitivity (docs/web.md, 「Settings」, the voice section), with a
       test that shows how likely the chosen microphone's sound is speech against where a voice begins. -->
  <SettingsGroup data-audio-devices>
    <SettingsRow :label="$t('audio.label.input')" data-audio-input>
      <ChoiceSelect v-model="input" :items="inputs" value-key="value" class="w-60 max-w-full" :aria-label="$t('audio.label.input')" />
    </SettingsRow>
    <SettingsRow :label="$t('audio.label.output')" :description="choosable ? undefined : $t('audio.message.output_unsupported')" data-audio-output>
      <ChoiceSelect v-model="output" :items="outputs" value-key="value" class="w-60 max-w-full" :disabled="!choosable" :aria-label="$t('audio.label.output')" />
    </SettingsRow>
    <div class="flex flex-col pb-3">
      <SettingsRow :label="$t('audio.label.sensitivity')">
        <UButton
          color="neutral"
          variant="subtle"
          :icon="testing === 'on' ? 'i-material-symbols-stop-outline' : 'i-material-symbols-mic-outline'"
          :label="testing === 'on' ? $t('audio.action.stop') : $t('audio.action.test')"
          :loading="testing === 'opening'"
          :disabled="recording || testing === 'opening'"
          data-audio-test
          @click="testing === 'on' ? stopTest() : startTest()"
        />
      </SettingsRow>
      <div class="flex flex-col gap-3">
        <USlider v-model="sensitivity" :min="0" :max="100" :aria-label="$t('audio.label.sensitivity')" data-audio-sensitivity />
        <div
          class="relative h-2 overflow-hidden rounded-full bg-accented"
          role="meter"
          :aria-label="$t('audio.label.level')"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(level * 100)"
          data-audio-meter
        >
          <div class="h-full bg-primary" :style="{ width: `${level * 100}%` }" />
          <div class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-inverted" :style="{ left: `${thresholdsOf(choice.sensitivity).begin * 100}%` }" data-audio-threshold />
        </div>
      </div>
      <p v-if="failure !== ''" role="alert" class="pt-2 text-sm text-error">{{ failure }}</p>
    </div>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { audioDevices, outputChoosable, testMicrophone, thresholdsOf, useAudioChoice } from "~/domain/audio-devices";
import { appUrl } from "~/domain/urls";

const props = defineProps<{
  // Whether a recording holds the microphone, which ends a test.
  recording: boolean;
}>();

const { t } = useI18n();
const { choice, keep } = useAudioChoice();
const devices = shallowRef<Awaited<ReturnType<typeof audioDevices>>>({ inputs: [], outputs: [] });
const choosable = ref(true);
const testing = ref<"" | "opening" | "on">("");
const level = ref(0);
const failure = ref("");
let closeTest: (() => void) | null = null;
// Counts the tests ended, so one whose microphone opens after its end is closed at once.
let ended = 0;

// The default first, then each device; a chosen one the browser does not list keeps a place under a number.
function choices(listed: MediaDeviceInfo[], chosen: string | null, unnamed: string): { label: string; value: string }[] {
  const named = listed.map((one, at) => ({ label: one.label || t(unnamed, { number: at + 1 }), value: one.deviceId }));

  if (chosen !== null && !named.some((one) => one.value === chosen)) named.push({ label: t(unnamed, { number: named.length + 1 }), value: chosen });

  return [{ label: t("audio.label.default_device"), value: "" }, ...named];
}

const inputs = computed(() => choices(devices.value.inputs, choice.value.input, "audio.label.microphone"));
const outputs = computed(() => choices(devices.value.outputs, choice.value.output, "audio.label.speaker"));
const input = computed({
  get: () => choice.value.input ?? "",
  set: (chosen: string) => {
    keep({ input: chosen || null });
    stopTest();
  }
});
const output = computed({ get: () => choice.value.output ?? "", set: (chosen: string) => keep({ output: chosen || null }) });
const sensitivity = computed({ get: () => choice.value.sensitivity, set: (chosen: number) => keep({ sensitivity: chosen }) });

async function list(): Promise<void> {
  devices.value = await audioDevices();
}

function stopTest(): void {
  ended += 1;
  closeTest?.();
  closeTest = null;
  testing.value = "";
  level.value = 0;
}

async function startTest(): Promise<void> {
  testing.value = "opening";
  failure.value = "";
  const asked = ended;

  try {
    const close = await testMicrophone(choice.value.input, appUrl("/live-talk/"), (speech) => (level.value = speech));

    if (asked !== ended) {
      close();
    } else {
      closeTest = close;
      testing.value = "on";
    }

    await list();
  } catch (error) {
    testing.value = "";
    failure.value = failureText(error, t("audio.error.microphone"));
  }
}

watch(
  () => props.recording,
  (recording) => {
    if (!recording) return;

    stopTest();
    // The recording's permission names the devices.
    void list();
  }
);

onMounted(() => {
  choosable.value = outputChoosable();
  navigator.mediaDevices.addEventListener("devicechange", list);
  void list();
});

onBeforeUnmount(() => {
  navigator.mediaDevices.removeEventListener("devicechange", list);
  stopTest();
});
</script>
