<template>
  <!-- A supervisor's live talk as a block of its settings form (docs/web.md, 「Live talk」): whether it is on, the
       model that answers first, none where the supervisor answers alone, and whether the room's recent messages go
       with a turn. Every change waits for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3" data-live-fields>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.live_talk") }}</h3>
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.live_read_failed") }}</p>
    <ContentSkeleton v-else-if="draft === null" :rows="1" :label="$t('agents.status.live_loading')">
      <SkeletonBar class="h-8 w-full rounded-md" />
    </ContentSkeleton>
    <template v-else>
      <div class="flex min-h-10 items-center justify-between gap-3">
        <span class="text-sm text-toned">{{ $t("agents.label.live_on") }}</span>
        <USwitch v-model="draft.liveOn" :disabled="busy" :aria-label="$t('agents.label.live_on')" />
      </div>
      <p v-if="refusalAt('liveOn') !== undefined" role="alert" class="break-words text-sm text-error">{{ refusalAt("liveOn") }}</p>
      <UFormField :label="$t('agents.label.live_model')" name="liveModel" :description="$t('agents.message.live_model_help')" :error="refusalAt('liveModel')">
        <ChoiceSelect v-model="modelChoice" :items="modelItems" value-key="value" class="w-full" :disabled="busy || !draft.liveOn" :aria-label="$t('agents.label.live_model')" />
      </UFormField>
      <div class="flex min-h-10 items-center justify-between gap-3">
        <span class="text-sm text-toned">{{ $t("agents.label.live_recent") }}</span>
        <USwitch v-model="draft.liveRecentOn" :disabled="busy || !draft.liveOn || draft.liveModel === null" :aria-label="$t('agents.label.live_recent')" />
      </div>
      <p v-if="refusalAt('liveRecentOn') !== undefined" role="alert" class="break-words text-sm text-error">{{ refusalAt("liveRecentOn") }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import type { SupervisorSettingsView } from "#shared/axes";

const props = defineProps<{ name: string }>();

const { t } = useI18n();

interface Draft {
  liveOn: boolean;
  liveModel: string | null;
  liveRecentOn: boolean;
}

// The choice of no separate answering model; no model's name holds a colon.
const ALONE = ":alone";

const held = ref<SupervisorSettingsView | null>(null);
const draft = ref<Draft | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<{ field: string; text: string } | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/settings`);

function draftOf(view: SupervisorSettingsView): Draft {
  return { liveOn: view.liveOn, liveModel: view.liveModel, liveRecentOn: view.liveRecentOn };
}

// A model held though no longer offered stays a choice, so the form shows what is set.
const modelItems = computed(() => {
  const members = held.value?.members ?? [];
  const local = held.value?.registrations ?? [];
  const set = held.value?.liveModel ?? null;
  const first = [{ label: t("agents.label.live_model_alone"), value: ALONE }];

  if (set !== null && ![...members, ...local].some((one) => one.name === set)) first.push({ label: set, value: set });

  const group = (label: string, models: { name: string; label: string }[]) =>
    models.length === 0 ? [] : [[{ type: "label" as const, label }, ...models.map((one) => ({ label: one.label, value: one.name }))]];

  return [first, ...group(t("agents.label.live_members"), members), ...group(t("agents.label.live_local"), local)];
});

const modelChoice = computed<string>({
  get: () => draft.value?.liveModel ?? ALONE,
  set: (value) => {
    if (draft.value !== null) draft.value = { ...draft.value, liveModel: value === ALONE ? null : value };
  }
});

function refusalAt(field: string): string | undefined {
  return refusal.value?.field === field ? refusal.value.text : undefined;
}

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

  const change = {
    ...(now.liveOn === before.liveOn ? {} : { liveOn: now.liveOn }),
    ...(now.liveModel === before.liveModel ? {} : { liveModel: now.liveModel }),
    ...(now.liveRecentOn === before.liveRecentOn ? {} : { liveRecentOn: now.liveRecentOn })
  };

  if (Object.keys(change).length === 0) return true;

  busy.value = true;
  refusal.value = null;

  try {
    const view = await $fetch<SupervisorSettingsView>(address.value, { method: "PATCH", body: change });

    held.value = view;
    draft.value = draftOf(view);

    return true;
  } catch (failure) {
    const field = (failure as { data?: { data?: { field?: unknown } } } | null)?.data?.data?.field;

    refusal.value = { field: field === "liveOn" || field === "liveRecentOn" ? field : "liveModel", text: failureText(failure, t("common.error.save_failed")) };

    return false;
  } finally {
    busy.value = false;
  }
}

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
