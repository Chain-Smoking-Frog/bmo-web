<template>
  <!-- The platform's peak hours that apply to a provider, in its settings (docs/web.md, 「System and organisation」, the
       providers tab; the agency's docs/peak-hours.md): each with the providers it is for, added, changed, and removed
       after asking, each taking effect by itself. -->
  <div class="flex min-w-0 flex-col gap-2" :data-peak-hours="props.provider.name">
    <span class="text-sm font-medium text-highlighted">{{ $t("agents.label.peak_hours") }}</span>
    <RestWindowList :windows="props.provider.peakHours" :providers="props.providers" :remove="remove" @edit="(window: HeldRestWindow) => dialog?.openEdit(window)" />
    <div class="flex justify-end">
      <UButton color="neutral" variant="outline" icon="i-material-symbols-add" :label="$t('agents.action.peak_add')" data-peak-add @click="dialog?.openAdd([props.provider.name])" />
    </div>

    <PeakHoursDialog ref="dialog" :providers="props.providers" :save="save" />
  </div>
</template>

<script setup lang="ts">
import type { ProviderView } from "#shared/axes";
import type { HeldRestWindow, RestProviderView, RestWindowAsk } from "#shared/rest-hours";

// A write may change what other providers hold, so `reread` reads them all again.
const props = defineProps<{ provider: ProviderView; providers: RestProviderView[]; reread: () => Promise<void> }>();

const dialog = ref<{ openAdd: (chosen: string[] | null) => void; openEdit: (window: HeldRestWindow) => void } | null>(null);

async function written(): Promise<void> {
  void refreshNuxtData("peak-rest");
  await props.reread();
}

async function save(form: RestWindowAsk, id: number | null): Promise<void> {
  if (id === null) await $fetch<HeldRestWindow>("/api/peak-hours", { method: "POST", body: form });
  else await $fetch<HeldRestWindow>(`/api/peak-hours/${id}`, { method: "PUT", body: form });

  await written();
}

async function remove(window: HeldRestWindow): Promise<void> {
  await $fetch(`/api/peak-hours/${window.id}`, { method: "DELETE" });
  await written();
}
</script>
