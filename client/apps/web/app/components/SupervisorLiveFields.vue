<template>
  <!-- A supervisor's live talk as a tab of its settings form (docs/web.md, 「Live talk」): whether it is on, which
       session answers it and, for a separate one, its model and whether the two sessions talk to each other; then what
       hears and says it and how long a pause ends what is said. Each change waits for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3">
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.live_read_failed") }}</p>
    <ContentSkeleton v-else-if="draft === null" :rows="1" :label="$t('agents.status.live_loading')">
      <SkeletonBar class="h-8 w-full rounded-md" />
    </ContentSkeleton>
    <template v-else>
      <SettingsRow class="py-0!" :label="$t('agents.label.live_on')">
        <USwitch v-model="draft.liveOn" :disabled="busy" :aria-label="$t('agents.label.live_on')" />
      </SettingsRow>

      <UFormField :label="$t('agents.label.live_answer')" name="liveAnswer">
        <ChoiceSelect v-model="draft.liveAnswer" :items="answerItems" value-key="value" class="w-full" :disabled="busy" :aria-label="$t('agents.label.live_answer')" />
      </UFormField>

      <template v-if="draft.liveAnswer === 'separate'">
        <div>
          <RoadField v-model="roadShown" :line="SUPERVISOR_LINE" :whole="false" follows :follows-label="followsLabel" :disabled="busy" :runs-as-owner="props.runsAsOwner" />
        </div>

        <UFormField :description="$t('agents.message.live_exchange_hint')">
          <SettingsRow class="py-0!" :label="$t('agents.label.live_exchange')">
            <USwitch v-model="draft.liveExchange" :disabled="busy" :aria-label="$t('agents.label.live_exchange')" />
          </SettingsRow>
        </UFormField>
      </template>

      <UFormField v-for="side in SIDES" :key="side.field" :label="$t(SPEECH_KIND_WORDS[side.kind])" :name="side.field" :description="sentTo(draft[side.field])">
        <ChoiceSelect v-model="draft[side.field]" :items="serviceItems(side.kind, draft[side.field])" value-key="value" class="w-full" :disabled="busy" :loading="servicesStatus === 'pending'" :aria-label="$t(SPEECH_KIND_WORDS[side.kind])" />
      </UFormField>
      <p v-if="servicesStatus === 'error'" role="alert" class="text-sm text-error">{{ $t("speech.error.read_failed") }}</p>

      <UFormField v-for="wait in waits" :key="wait.field" :label="$t(wait.label)" :name="wait.field" :description="wait.line">
        <UInputNumber v-model="draft[wait.field]" :step="0.1" :step-snapping="false" :min="wait.min" :max="wait.max" :placeholder="wait.fallback" class="w-32" :disabled="busy" :aria-label="$t(wait.label)" />
      </UFormField>

      <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error">{{ refusal }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { emptyRoad, markedDefault, SUPERVISOR_LINE } from "~/domain/axes";
import { sameValue } from "~/domain/form-values";
import { SPEECH_KIND_WORDS } from "~/domain/speech-services";
import { useSupervisorSettingsDraft } from "~/domain/supervisor-settings-draft";

import type { LiveAnswer, LiveRoad, RoadView, SupervisorSettingsView } from "#shared/axes";
import type { SpeechKind, SpeechProvider, SpeechService } from "#shared/speech-services";

const props = defineProps<{ name: string; runsAsOwner: boolean }>();

const { t } = useI18n();

interface Draft {
  liveOn: boolean;
  liveAnswer: LiveAnswer;
  liveRoad: LiveRoad | null;
  liveExchange: boolean;
  // A registration's number, DEFAULT for none chosen.
  liveHearing: number;
  liveVoice: number;
  // Seconds; none for the default.
  liveSilenceMs: number | null | undefined;
  livePatienceMs: number | null | undefined;
}

const DEFAULT = 0;

const SIDES = [
  { field: "liveHearing", kind: "hearing" },
  { field: "liveVoice", kind: "speech" }
] as const;

const WAITS = [
  { field: "liveSilenceMs", label: "agents.label.live_silence", line: "agents.message.live_silence_hint" },
  { field: "livePatienceMs", label: "agents.label.live_patience", line: "agents.message.live_patience_hint" }
] as const;

const FIELDS = ["liveOn", "liveAnswer", "liveRoad", "liveExchange", "liveHearing", "liveVoice", "liveSilenceMs", "livePatienceMs"] as const;

function draftOf(view: SupervisorSettingsView): Draft {
  return {
    liveOn: view.liveOn,
    liveAnswer: view.liveAnswer,
    liveRoad: view.liveRoad,
    liveExchange: view.liveExchange,
    liveHearing: view.liveHearing ?? DEFAULT,
    liveVoice: view.liveVoice ?? DEFAULT,
    liveSilenceMs: view.liveSilenceMs === null ? null : view.liveSilenceMs / 1000,
    livePatienceMs: view.livePatienceMs === null ? null : view.livePatienceMs / 1000
  };
}

// A field as the agency holds it: null is its default.
function held(draft: Draft, field: (typeof FIELDS)[number]): unknown {
  if (field === "liveHearing" || field === "liveVoice") return draft[field] === DEFAULT ? null : draft[field];
  if (field === "liveSilenceMs" || field === "livePatienceMs") {
    const typed = draft[field];

    return typed === null || typed === undefined ? null : Math.round(typed * 1000);
  }

  return draft[field];
}

const answerItems = computed(() => [
  { label: markedDefault(t, t("agents.label.live_answer_separate"), true), value: "separate" as const },
  { label: t("agents.label.live_answer_working"), value: "working" as const }
]);

const followsLabel = computed(() => markedDefault(t, t("agents.label.live_road_supervisor"), true));

// The talk session's road as the road field reads and writes it: none where it follows the supervisor's model.
const roadShown = computed<RoadView>({
  get: () => ({ ...emptyRoad(), ...draft.value?.liveRoad }),
  set: (road) => {
    if (draft.value !== null) draft.value.liveRoad = road.provider === "" ? null : { provider: road.provider, model: road.model };
  }
});

const { held: view, draft, failed, busy, refusal } = useSupervisorSettingsDraft<Draft, string>(() => props.name, {
  draftOf,
  changeOf: (now, opened) => Object.fromEntries(FIELDS.filter((field) => !sameValue(held(now, field), held(opened, field))).map((field) => [field, held(now, field)])),
  refusalOf: (failure) => failureText(failure, t("common.error.save_failed"))
});

// What the supervisor's owner may use, and the providers' names.
const { data: services, status: servicesStatus } = useFetch<SpeechService[]>(() => `/api/supervisors/${encodeURIComponent(props.name)}/speech-services`, { lazy: true, server: false });
const { data: providers } = useFetch<SpeechProvider[]>("/api/speech-services/providers", { lazy: true, server: false });

// The default first; a chosen one the read list no longer holds stays, said to be deleted.
function serviceItems(kind: SpeechKind, chosen: number) {
  const offered = (services.value ?? []).filter((one) => one.kind === kind).map((one) => ({ value: one.id, label: one.label }));
  const listed = chosen === DEFAULT || offered.some((one) => one.value === chosen);
  const gone = listed ? [] : [{ value: chosen, label: servicesStatus.value === "success" ? t("speech.label.deleted") : String(chosen) }];

  return [{ value: DEFAULT, label: t("speech.label.use_default") }, ...offered, ...gone];
}

function sentTo(chosen: number): string | undefined {
  const service = services.value?.find((one) => one.id === chosen);

  if (service === undefined) return undefined;

  const provider = providers.value?.find((one) => one.key === service.provider)?.name ?? service.provider;

  return t(service.kind === "hearing" ? "speech.message.hearing_to" : "speech.message.voice_to", { provider });
}

// Each wait with its range and default in seconds, none where the agency sends no range.
const waits = computed(() =>
  WAITS.flatMap((wait) => {
    const range = view.value?.liveWaits?.[wait.field];

    if (range === undefined) return [];

    const said = { min: range.min / 1000, max: range.max / 1000, fallback: String(range.default / 1000) };

    return [{ ...wait, ...said, line: t(wait.line, said) }];
  })
);

defineExpose({ refused: computed(() => refusal.value !== null) });
</script>
