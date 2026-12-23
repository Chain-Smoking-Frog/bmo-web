<template>
  <!-- A supervisor's live talk as a block of its settings form (docs/web.md, 「Live talk」): whether it is on, which
       session answers it and, for a separate one, its model and whether the two sessions talk to each other. Each
       change waits for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3" data-live-fields>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.live_talk") }}</h3>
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
        <div data-live-road>
          <RoadField v-model="roadShown" :line="SUPERVISOR_LINE" :whole="false" follows :follows-label="followsLabel" :disabled="busy" :runs-as-owner="props.runsAsOwner" />
        </div>

        <UFormField :description="$t('agents.message.live_exchange_hint')">
          <SettingsRow class="py-0!" :label="$t('agents.label.live_exchange')">
            <USwitch v-model="draft.liveExchange" :disabled="busy" :aria-label="$t('agents.label.live_exchange')" />
          </SettingsRow>
        </UFormField>
      </template>

      <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error">{{ refusal }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import { emptyRoad, markedDefault, SUPERVISOR_LINE } from "~/domain/axes";
import { sameValue } from "~/domain/form-values";

import type { LiveAnswer, LiveRoad, RoadView, SupervisorSettingsView } from "#shared/axes";

const props = defineProps<{ name: string; runsAsOwner: boolean }>();

const { t } = useI18n();

interface Draft {
  liveOn: boolean;
  liveAnswer: LiveAnswer;
  liveRoad: LiveRoad | null;
  liveExchange: boolean;
}

const FIELDS = ["liveOn", "liveAnswer", "liveRoad", "liveExchange"] as const;

const held = ref<SupervisorSettingsView | null>(null);
const draft = ref<Draft | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<string | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/settings`);

function draftOf(view: SupervisorSettingsView): Draft {
  return { liveOn: view.liveOn, liveAnswer: view.liveAnswer, liveRoad: view.liveRoad, liveExchange: view.liveExchange };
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

async function read(): Promise<void> {
  try {
    const view = await $fetch<SupervisorSettingsView>(address.value);

    held.value = view;
    draft.value = draftOf(view);
    failed.value = false;
  } catch {
    failed.value = true;
  }
}

const changes = useOpenedWith(() => draft.value, { ready: () => draft.value !== null });

async function save(): Promise<boolean> {
  const now = draft.value;
  const before = held.value;

  if (now === null || before === null) return true;

  const saved = draftOf(before);
  const change = Object.fromEntries(FIELDS.filter((field) => !sameValue(now[field], saved[field])).map((field) => [field, now[field]]));

  if (Object.keys(change).length === 0) return true;

  busy.value = true;
  refusal.value = null;

  try {
    const view = await $fetch<SupervisorSettingsView>(address.value, { method: "PATCH", body: change });

    held.value = view;
    draft.value = draftOf(view);

    return true;
  } catch (failure) {
    refusal.value = failureText(failure, t("common.error.save_failed"));

    return false;
  } finally {
    busy.value = false;
  }
}

defineExpose({ refused: computed(() => refusal.value !== null) });

useFormPart({
  dirty: changes,
  save,
  discard: () => {
    draft.value = held.value === null ? null : draftOf(held.value);
    refusal.value = null;
  }
});

onMounted(() => void read());
</script>
