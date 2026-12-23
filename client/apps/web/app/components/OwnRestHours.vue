<template>
  <!-- The reader's automatic rest hours (docs/web.md, 「Settings」, the own-agents section): their own windows and the
       platform's defaults that apply to them in one list, and the providers they take no default for. -->
  <section class="flex min-w-0 flex-col" :aria-label="$t('own_agents.title.rest_hours')" data-own-rest-hours>
    <div class="flex h-12 shrink-0 items-center px-4">
      <h2 class="text-sm font-medium text-highlighted">{{ $t("own_agents.title.rest_hours") }}</h2>
    </div>

    <ContentSkeleton v-if="view === null && failure === ''" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('own_agents.status.rest_loading')">
      <div class="flex flex-col gap-1 px-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonLine width="w-1/2" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3 px-4">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" @click="void read()" />
    </div>

    <div v-else class="flex min-w-0 flex-col gap-4 px-4 py-3">
      <UFormField :label="$t('own_agents.label.rest_without')" :error="withoutRefusal || undefined" data-rest-without>
        <ChoiceSelect :model-value="draft ?? view.withoutDefaults" :items="providerItems" value-key="value" multiple class="w-full" :placeholder="$t('own_agents.label.rest_without_none')" :aria-label="$t('own_agents.label.rest_without')" :loading="saving" :disabled="saving" @update:model-value="(picked: string[]) => (draft = [...picked].sort())" @update:open="(open: boolean) => !open && void saveWithout()" />
      </UFormField>

      <RestWindowList :windows="rows" :providers="view.providers" :remove="remove" @edit="(window: RestRow) => dialog?.openEdit(window)" />
    </div>

    <PeakHoursDialog ref="dialog" :providers="view?.providers ?? []" :save="save" />
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { appliedDefaults } from "~/domain/peak-hours";

import type { RestRow } from "~/domain/peak-hours";
import type { HeldRestWindow, OwnRestView, RestWindowAsk } from "#shared/rest-hours";

const { t } = useI18n();

const view = ref<OwnRestView | null>(null);
const failure = ref("");
// The providers picked for no default and not yet saved.
const draft = ref<string[] | null>(null);
const saving = ref(false);
const withoutRefusal = ref("");
const dialog = ref<{ openAdd: (chosen: string[] | null) => void; openEdit: (window: HeldRestWindow) => void } | null>(null);

const providerItems = computed(() => (view.value?.providers ?? []).map((one) => ({ label: one.label, value: one.name })));
const rows = computed((): RestRow[] => {
  if (view.value === null) return [];

  return [...view.value.windows, ...appliedDefaults(view.value.defaults, view.value.withoutDefaults).map((one) => ({ ...one, isDefault: true }))];
});

async function read(): Promise<void> {
  failure.value = "";
  try {
    view.value = await $fetch<OwnRestView>("/api/account/rest-hours");
  } catch (error) {
    failure.value = failureText(error, t("own_agents.error.rest_read_failed"));
  }
}

onMounted(() => void read());

// The agents' resting marks, read again after a write.
const reread = (): void => void refreshNuxtData("peak-rest");

async function saveWithout(): Promise<void> {
  const picked = draft.value;

  if (picked === null || view.value === null) return;
  if (picked.join() === [...view.value.withoutDefaults].sort().join()) {
    draft.value = null;

    return;
  }

  saving.value = true;
  withoutRefusal.value = "";
  try {
    view.value = await $fetch<OwnRestView>("/api/account/rest-hours", { method: "PUT", body: { withoutDefaults: picked } });
    reread();
  } catch (error) {
    withoutRefusal.value = failureText(error, t("common.error.save_failed"));
  } finally {
    draft.value = null;
    saving.value = false;
  }
}

async function save(form: RestWindowAsk, id: number | null): Promise<void> {
  const saved = id === null
    ? await $fetch<HeldRestWindow>("/api/account/rest-hours", { method: "POST", body: form })
    : await $fetch<HeldRestWindow>(`/api/account/rest-hours/${id}`, { method: "PUT", body: form });

  if (view.value !== null) view.value.windows = id === null ? [...view.value.windows, saved] : view.value.windows.map((one) => (one.id === saved.id ? saved : one));
  reread();
}

async function remove(window: RestRow): Promise<void> {
  await $fetch(`/api/account/rest-hours/${window.id}`, { method: "DELETE" });
  if (view.value !== null) view.value.windows = view.value.windows.filter((one) => one.id !== window.id);
  reread();
}

defineExpose({
  addLabel: computed(() => t("agents.title.peak_add")),
  addDisabled: computed(() => view.value === null),
  openAdd: () => dialog.value?.openAdd(null)
});
</script>
