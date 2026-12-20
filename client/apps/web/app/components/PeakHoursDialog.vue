<template>
  <!-- One window of a provider's peak hours, added or changed (docs/web.md, 「System and organisation」, the providers
       tab): its weekdays, its start and end, and the time zone they are read on, saved together. A field the agency
       refuses keeps the box open with the reason under that field. -->
  <SettingsDialog v-model:open="open" :title="editing === null ? $t('agents.title.peak_add') : $t('agents.title.peak_edit')" :description="props.providerLabel" :dirty="changes">
    <form id="peak-hours-form" class="flex flex-col gap-4" data-peak-form @submit.prevent="save">
      <UFormField :label="$t('agents.label.peak_days')" name="days" :error="errorAt('days')">
        <ChoiceSelect :model-value="form.days" :items="dayItems" value-key="value" multiple class="w-full" :aria-label="$t('agents.label.peak_days')" @update:model-value="chooseDays" />
      </UFormField>

      <div class="flex min-w-0 gap-2">
        <UFormField :label="$t('agents.label.peak_starts')" name="starts" :error="errorAt('starts')" class="min-w-0 flex-1">
          <UInput v-model="form.starts" type="time" class="w-full" :aria-label="$t('agents.label.peak_starts')" />
        </UFormField>
        <UFormField :label="$t('agents.label.peak_ends')" :description="$t('agents.message.peak_ends_hint')" name="ends" :error="errorAt('ends')" class="min-w-0 flex-1">
          <UInput v-model="form.ends" type="time" class="w-full" :aria-label="$t('agents.label.peak_ends')" />
        </UFormField>
      </div>

      <UFormField :label="$t('agents.label.peak_timezone')" name="timezone" :error="errorAt('timezone')">
        <ChoiceSelect v-model="form.timezone" :items="zoneItems" value-key="value" class="w-full" :aria-label="$t('agents.label.peak_timezone')" />
      </UFormField>

      <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" form="peak-hours-form" :label="editing === null ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || !peakHoursFilled(form)" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { failureText } from "bmo-ui/app/domain/errors";

import { ISO_WEEKDAYS, peakHoursFilled, peakHoursForm, timeZones } from "~/domain/peak-hours";

import type { PeakHoursView } from "#shared/axes";

const props = defineProps<{ provider: string; providerLabel: string }>();
// The window as the agency answered it.
const emit = defineEmits<{ saved: [window: PeakHoursView] }>();
const { t } = useI18n();

const open = ref(false);
const busy = ref(false);
const editing = ref<number | null>(null);
const form = ref(peakHoursForm(null));
const changes = useOpenedWith(() => form.value, { open });
const refusal = ref<{ place: string; text: string } | null>(null);

const dayItems = computed(() => ISO_WEEKDAYS.map((one) => ({ label: t(one.label), value: one.day })));
const zoneItems = computed(() => timeZones(form.value.timezone).map((zone) => ({ label: zone, value: zone })));

// Held in the week's order, so a day taken off and chosen again is no change.
function chooseDays(days: number[]): void {
  form.value.days = [...days].sort((one, other) => one - other);
}

function errorAt(place: string): string | undefined {
  return refusal.value?.place === place ? refusal.value.text : undefined;
}

function show(window: PeakHoursView | null): void {
  editing.value = window?.id ?? null;
  form.value = peakHoursForm(window);
  refusal.value = null;
  open.value = true;
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  const path = `/api/providers/${encodeURIComponent(props.provider)}/peak-hours`;

  try {
    const saved = editing.value === null
      ? await $fetch<PeakHoursView>(path, { method: "POST", body: form.value })
      : await $fetch<PeakHoursView>(`${path}/${editing.value}`, { method: "PATCH", body: form.value });

    await changes.take();
    emit("saved", saved);
    open.value = false;
  } catch (error) {
    const field = (error as { data?: { data?: { field?: unknown } } } | null)?.data?.data?.field;
    const place = typeof field === "string" && ["days", "starts", "ends", "timezone"].includes(field) ? field : "form";

    refusal.value = { place, text: failureText(error, t("common.error.save_failed")) };
  } finally {
    busy.value = false;
  }
}

defineExpose({ openAdd: () => show(null), openEdit: (window: PeakHoursView) => show(window) });
</script>
