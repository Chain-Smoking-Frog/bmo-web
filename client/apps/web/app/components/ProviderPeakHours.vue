<template>
  <!-- A provider's peak hours, in its settings (docs/web.md, 「System and organisation」, the providers tab; the agency's
       docs/peak-hours.md): each window as its zone writes it and as Korea's clock reads it, added, changed, and removed
       after asking, each taking effect by itself. -->
  <div class="flex min-w-0 flex-col gap-2" :data-peak-hours="props.provider.name">
    <span class="text-sm font-medium text-highlighted">{{ $t("agents.label.peak_hours") }}</span>
    <RestWindowList :windows="props.provider.peakHours" :remove="remove" @edit="(at: number) => dialog?.openEdit(at, props.provider.peakHours[at]!)" />
    <div class="flex justify-end">
      <UButton color="neutral" variant="outline" icon="i-material-symbols-add" :label="$t('agents.action.peak_add')" data-peak-add @click="dialog?.openAdd()" />
    </div>

    <PeakHoursDialog ref="dialog" :provider-label="props.provider.label" :save="save" />
  </div>
</template>

<script setup lang="ts">
import type { PeakHoursAsk, PeakHoursView, ProviderView } from "#shared/axes";

const props = defineProps<{ provider: ProviderView }>();
// The provider's windows as they stand after a change.
const emit = defineEmits<{ changed: [peakHours: PeakHoursView[]] }>();

const dialog = ref<{ openAdd: () => void; openEdit: (at: number, window: PeakHoursAsk) => void } | null>(null);

const path = (): string => `/api/providers/${encodeURIComponent(props.provider.name)}/peak-hours`;

async function save(form: PeakHoursAsk, at: number | null): Promise<void> {
  const held = props.provider.peakHours;
  const saved = at === null
    ? await $fetch<PeakHoursView>(path(), { method: "POST", body: form })
    : await $fetch<PeakHoursView>(`${path()}/${held[at]!.id}`, { method: "PATCH", body: form });

  emit("changed", at === null ? [...held, saved] : held.map((one) => (one.id === saved.id ? saved : one)));
}

async function remove(at: number): Promise<void> {
  const window = props.provider.peakHours[at]!;

  await $fetch(`${path()}/${window.id}`, { method: "DELETE" });
  emit("changed", props.provider.peakHours.filter((one) => one.id !== window.id));
}
</script>
