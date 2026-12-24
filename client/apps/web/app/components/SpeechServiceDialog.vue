<template>
  <!-- A speech service added or changed (docs/web.md, 「Live talk」): its kind, provider and where it is called, its
       key, which is written and never shown, for a platform one who may use it, and a trial of what stands typed
       before it is saved. -->
  <SettingsDialog v-model:open="open" :title="$t(props.saved === null ? 'speech.title.add' : 'speech.title.edit')" :dirty="changes">
    <UForm id="speech-service-form" :state="draft" class="flex flex-col gap-4" @submit="save">
      <UFormField :label="$t('common.label.kind')" name="kind">
        <ChoiceSelect :model-value="draft.kind" :items="kindItems" value-key="value" class="w-full" :disabled="busy || props.saved !== null" @update:model-value="(value: unknown) => pick(value as SpeechKind, null)" />
      </UFormField>
      <UFormField :label="$t('speech.label.provider')" name="provider" required>
        <ChoiceSelect :model-value="draft.provider" :items="providerItems" value-key="value" class="w-full" :disabled="busy" @update:model-value="(value: unknown) => pick(draft.kind, value as string)" />
      </UFormField>
      <UFormField :label="$t('common.label.name')" name="label" required>
        <UInput v-model="draft.label" class="w-full" autocomplete="off" />
      </UFormField>
      <UFormField :label="$t('speech.label.address')" :description="$t('speech.message.address_hint')" name="address" required>
        <UInput v-model="draft.address" type="url" inputmode="url" class="w-full" autocomplete="off" placeholder="https://" />
      </UFormField>
      <UFormField :label="$t('speech.label.model')" name="model" required>
        <UInput v-model="draft.model" class="w-full" autocomplete="off" autocapitalize="off" spellcheck="false" />
      </UFormField>
      <UFormField v-if="draft.kind === 'speech'" :label="$t('speech.label.voice_id')" name="voice" required>
        <UInput v-model="draft.voice" class="w-full" autocomplete="off" autocapitalize="off" spellcheck="false" />
      </UFormField>
      <UFormField :label="$t('speech.label.key')" :description="props.saved?.keyHeld === true ? $t('speech.message.key_kept') : undefined" name="key">
        <UInput v-model="draft.key" type="password" class="w-full" autocomplete="new-password" />
      </UFormField>

      <template v-if="props.scope === 'platform'">
        <SettingsRow class="py-0!" :label="$t('speech.label.everyone_may')">
          <USwitch v-model="draft.everyone" :aria-label="$t('speech.label.everyone_may')" />
        </SettingsRow>
        <UFormField v-if="!draft.everyone" :label="$t('speech.label.chosen')" name="people">
          <p v-if="subjectsFailure !== ''" role="alert" class="break-words text-sm text-error">{{ subjectsFailure }}</p>
          <ContentSkeleton v-else-if="subjects === null" :rows="3" :label="$t('speech.status.subjects_loading')">
            <SkeletonLine width="w-1/2" />
          </ContentSkeleton>
          <PickList v-else v-model="draft.people" :items="subjectItems" :label="$t('speech.label.chosen')" :disabled="busy" />
        </UFormField>
      </template>

      <!-- The trial, and what it and a talk send the provider. -->
      <div class="flex min-w-0 flex-col gap-2">
        <p class="text-sm text-muted">{{ $t(draft.kind === "hearing" ? "speech.message.hearing_sent" : "speech.message.voice_sent") }}</p>
        <div>
          <UButton
            color="neutral"
            variant="outline"
            :icon="recording === null ? (draft.kind === 'hearing' ? 'i-material-symbols-mic-outline' : 'i-material-symbols-volume-up-outline') : 'i-material-symbols-stop'"
            :label="$t(recording === null ? 'speech.action.try' : 'speech.action.stop_recording')"
            :loading="trying"
            :disabled="busy || trying || (recording === null && !ready)"
            data-speech-try
            @click="void tryIt()"
          />
        </div>
        <p v-if="recording !== null" role="status" class="text-sm text-muted">{{ $t("speech.status.recording", { n: RECORD_SECONDS }) }}</p>
        <template v-if="tried !== null">
          <p class="text-sm text-muted tabular-nums">{{ $t("speech.label.took", { seconds: (tried.ms / 1000).toFixed(1) }) }}</p>
          <p v-if="tried.text !== undefined" class="break-words text-sm text-highlighted" data-speech-heard>{{ tried.text === "" ? $t("speech.message.heard_nothing") : tried.text }}</p>
          <audio v-if="tried.sound !== undefined" :src="`data:audio/wav;base64,${tried.sound}`" controls autoplay class="w-full" />
        </template>
        <p v-if="tryFailure !== ''" role="alert" class="break-words text-sm text-error">{{ tryFailure }}</p>
      </div>

      <UAlert v-if="failure !== ''" color="error" variant="subtle" :description="failure" class="whitespace-pre-line" />
    </UForm>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
      <UButton type="submit" form="speech-service-form" :label="$t(props.saved === null ? 'common.action.add' : 'common.action.save')" :loading="busy" :disabled="busy || !ready || !changes.dirty.value" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { startSpeechRecording } from "~/domain/speech-recording";
import { SPEECH_KIND_WORDS, speechSubjects } from "~/domain/speech-services";

import type { SpeechRecording } from "~/domain/speech-recording";
import type { SpeechSubject } from "~/domain/speech-services";
import type { SpeechKind, SpeechProvider, SpeechService, SpeechServiceTested } from "#shared/speech-services";

// How long a trial records at most.
const RECORD_SECONDS = 8;

const props = defineProps<{ scope: "me" | "platform"; saved: SpeechService | null; providers: SpeechProvider[] }>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });

const { t, locale } = useI18n();

const draft = reactive({ kind: "hearing" as SpeechKind, provider: "", label: "", address: "", model: "", voice: "", key: "", everyone: false, people: [] as string[] });
const busy = ref(false);
const failure = ref("");
const subjects = ref<SpeechSubject[] | null>(null);
const subjectsFailure = ref("");
const recording = ref<SpeechRecording | null>(null);
const trying = ref(false);
const tried = ref<SpeechServiceTested | null>(null);
const tryFailure = ref("");

const kindItems = computed(() => (["hearing", "speech"] as const).map((value) => ({ value, label: t(SPEECH_KIND_WORDS[value]) })));
const offering = computed(() => props.providers.filter((one) => one.offers.some((offer) => offer.kind === draft.kind)));
const providerItems = computed(() => offering.value.map((one) => ({ value: one.key, label: one.name })));
const subjectItems = computed(() => (subjects.value ?? []).map((one) => ({ ...one, badge: t(one.unit ? "members.label.unit" : "members.label.person") })));

const ready = computed(() =>
  [draft.provider, draft.label, draft.address, draft.model, ...(draft.kind === "speech" ? [draft.voice] : [])].every((value) => value.trim() !== "")
);
const changes = useOpenedWith(() => draft, { open });

// The kind and the provider picked, the address and the model filled from the provider's form.
function pick(kind: SpeechKind, provider: string | null): void {
  draft.kind = kind;

  const form = props.providers.find((one) => one.key === provider && one.offers.some((offer) => offer.kind === kind)) ?? offering.value[0];

  draft.provider = form?.key ?? "";
  draft.address = form?.address ?? "";
  draft.model = form?.offers.find((offer) => offer.kind === kind)?.model ?? "";
  draft.voice = "";
}

// Whatever was tried no longer answers for what stands now.
let trial = 0;

function dropTrial(): void {
  trial += 1;
  recording.value?.cancel();
  recording.value = null;
  trying.value = false;
  tried.value = null;
  tryFailure.value = "";
}

watch(() => [draft.kind, draft.provider, draft.address, draft.model, draft.voice, draft.key], dropTrial);

watch(
  open,
  (now) => {
    dropTrial();
    if (!now) return;

    const saved = props.saved;

    Object.assign(draft, {
      kind: saved?.kind ?? "hearing",
      provider: saved?.provider ?? "",
      label: saved?.label ?? "",
      address: saved?.address ?? "",
      model: saved?.model ?? "",
      voice: saved?.voice ?? "",
      key: "",
      everyone: saved?.everyone ?? false,
      people: [...(saved?.people ?? [])]
    });
    if (saved === null) pick("hearing", null);
    failure.value = "";
    if (props.scope === "platform") void readSubjects();
  },
  { immediate: true }
);

onBeforeUnmount(dropTrial);

async function readSubjects(): Promise<void> {
  subjectsFailure.value = "";

  try {
    subjects.value = await speechSubjects();
  } catch (error) {
    subjectsFailure.value = failureText(error, t("speech.error.subjects_failed"));
  }
}

// The registration as typed, the key only where one was.
function registration() {
  return {
    provider: draft.provider,
    address: draft.address.trim(),
    model: draft.model.trim(),
    ...(draft.kind === "speech" ? { voice: draft.voice.trim() } : {}),
    ...(draft.key.trim() === "" ? {} : { key: draft.key.trim() })
  };
}

async function tryIt(): Promise<void> {
  if (draft.kind === "speech") return await send({ text: t("speech.message.trial_line") });
  if (recording.value !== null) return await heard();

  dropTrial();

  const at = trial;

  trying.value = true;

  try {
    const started = await startSpeechRecording();

    if (at !== trial) return started.cancel();

    recording.value = started;
    setTimeout(() => {
      if (recording.value !== null && at === trial) void heard();
    }, RECORD_SECONDS * 1000);
  } catch {
    if (at === trial) tryFailure.value = t("room.error.live_mic_failed");
  } finally {
    if (at === trial) trying.value = false;
  }
}

async function heard(): Promise<void> {
  const taken = recording.value;

  if (taken === null) return;

  const at = trial;

  recording.value = null;
  trying.value = true;

  try {
    const sound = await taken.stop();

    if (at === trial) await send({ sound });
  } catch {
    if (at !== trial) return;

    trying.value = false;
    tryFailure.value = t("speech.error.record_failed");
  }
}

async function send(said: { text: string } | { sound: string }): Promise<void> {
  const at = ++trial;

  trying.value = true;
  tried.value = null;
  tryFailure.value = "";

  try {
    const answer = await $fetch<SpeechServiceTested>("/api/speech-services/tests", {
      method: "POST",
      query: { scope: props.scope },
      body: { ...(props.saved === null ? {} : { id: props.saved.id }), kind: draft.kind, ...registration(), ...said, language: locale.value.split("-")[0] }
    });

    if (at === trial) tried.value = answer;
  } catch (error) {
    if (at === trial) tryFailure.value = failureText(error, t("speech.error.try_failed"));
  } finally {
    if (at === trial) trying.value = false;
  }
}

async function save(): Promise<void> {
  if (!ready.value || !changes.dirty.value) return;

  const access = props.scope === "me" ? {} : { everyone: draft.everyone, people: draft.everyone ? [] : draft.people };
  const body = { label: draft.label.trim(), ...registration(), ...access };

  busy.value = true;
  failure.value = "";

  try {
    if (props.saved === null) await $fetch("/api/speech-services", { method: "POST", query: { scope: props.scope }, body: { kind: draft.kind, ...body } });
    else await $fetch(`/api/speech-services/${props.saved.id}`, { method: "PATCH", query: { scope: props.scope }, body });

    open.value = false;
    emit("saved");
  } catch (error) {
    failure.value = failureText(error, t("speech.error.save_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
