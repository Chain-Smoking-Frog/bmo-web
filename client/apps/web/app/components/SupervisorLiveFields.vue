<template>
  <!-- A supervisor's live talk as a block of its settings form (docs/web.md, 「Live talk」): the registered model that
       answers it, none where the talk is off, and whether the room's recent messages go with a turn. Every change
       waits for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3" data-live-fields>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.live_talk") }}</h3>
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.live_read_failed") }}</p>
    <ContentSkeleton v-else-if="draft === null" :rows="1" :label="$t('agents.status.live_loading')">
      <SkeletonBar class="h-8 w-full rounded-md" />
    </ContentSkeleton>
    <template v-else>
      <UFormField :label="$t('agents.label.live_model')" name="liveModel" :description="$t('agents.message.live_model_help')" :error="refusalAt('liveModel')">
        <ChoiceSelect v-model="modelChoice" :items="modelItems" value-key="value" class="w-full" :disabled="busy" :aria-label="$t('agents.label.live_model')" />
      </UFormField>
      <div class="flex min-h-10 items-center justify-between gap-3">
        <span class="text-sm text-toned">{{ $t("agents.label.live_recent") }}</span>
        <USwitch v-model="draft.liveRecentOn" :disabled="busy || draft.liveModel === null" :aria-label="$t('agents.label.live_recent')" />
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
  liveModel: string | null;
  liveRecentOn: boolean;
}

// The choice that turns the live talk off; no registration's name holds a colon.
const NONE = ":none";

const held = ref<SupervisorSettingsView | null>(null);
const draft = ref<Draft | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<{ field: string; text: string } | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/settings`);

function draftOf(view: SupervisorSettingsView): Draft {
  return { liveModel: view.liveModel, liveRecentOn: view.liveRecentOn };
}

// A model held though no longer offered stays a choice, so the form shows what is set.
const modelItems = computed(() => {
  const offered = held.value?.registrations.map((one) => ({ label: one.label, value: one.name })) ?? [];
  const set = held.value?.liveModel ?? null;

  if (set !== null && !offered.some((one) => one.value === set)) offered.push({ label: set, value: set });

  return [{ label: t("agents.label.live_model_none"), value: NONE }, ...offered];
});

const modelChoice = computed<string>({
  get: () => draft.value?.liveModel ?? NONE,
  set: (value) => {
    if (draft.value !== null) draft.value = { ...draft.value, liveModel: value === NONE ? null : value };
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

    refusal.value = { field: field === "liveRecentOn" ? field : "liveModel", text: failureText(failure, t("common.error.save_failed")) };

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
