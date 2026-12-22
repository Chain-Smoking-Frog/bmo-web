<template>
  <!-- A supervisor's live talk as a block of its settings form (docs/web.md, 「Live talk」): whether it is on. The
       change waits for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3" data-live-fields>
    <div class="flex min-h-10 items-center justify-between gap-3">
      <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.live_talk") }}</h3>
      <USwitch v-if="draft !== null" v-model="draft.liveOn" :disabled="busy" :aria-label="$t('agents.label.live_on')" />
    </div>
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.live_read_failed") }}</p>
    <ContentSkeleton v-else-if="draft === null" :rows="1" :label="$t('agents.status.live_loading')">
      <SkeletonBar class="h-8 w-full rounded-md" />
    </ContentSkeleton>
    <template v-else>
      <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error">{{ refusal }}</p>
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
}

const held = ref<SupervisorSettingsView | null>(null);
const draft = ref<Draft | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<string | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/settings`);

function draftOf(view: SupervisorSettingsView): Draft {
  return { liveOn: view.liveOn };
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

  const change = now.liveOn === before.liveOn ? {} : { liveOn: now.liveOn };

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
