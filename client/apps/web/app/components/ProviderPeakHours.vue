<template>
  <!-- A provider's peak hours, in its settings (docs/web.md, 「System and organisation」, the providers tab; the agency's
       docs/peak-hours.md): each window as its zone writes it and as Korea's clock reads it, added, changed, and removed
       after asking, each taking effect by itself. -->
  <div class="flex min-w-0 flex-col gap-2" :data-peak-hours="props.provider.name">
    <span class="text-sm font-medium text-highlighted">{{ $t("agents.label.peak_hours") }}</span>
    <EmptyState v-if="props.provider.peakHours.length === 0" data-peak-none :text="$t('agents.status.peak_none')" />
    <ul v-else class="flex min-w-0 flex-col gap-2">
      <li v-for="window in props.provider.peakHours" :key="window.id" class="flex min-w-0 flex-col gap-2" :data-peak-window="window.id">
        <div class="flex min-w-0 items-start gap-2">
          <div class="flex min-w-0 flex-1 flex-col text-sm">
            <span class="break-words tabular-nums text-highlighted" data-peak-time>{{ line(window.days, window.starts, window.ends, endsNextDay(window)) }}</span>
            <span class="break-all text-muted" data-peak-zone>{{ window.timezone }}</span>
            <span v-if="korean(window) !== null" class="break-words tabular-nums text-muted" data-peak-korean>{{ korean(window) }}</span>
          </div>
          <div class="flex shrink-0 gap-1">
            <IconButton size="sm" icon="i-material-symbols-edit-outline" :label="$t('agents.aria.peak_edit', { time: summary(window) })" data-peak-edit @click="dialog?.openEdit(window)" />
            <IconButton size="sm" icon="i-material-symbols-delete-outline" :label="$t('agents.aria.peak_delete', { time: summary(window) })" data-peak-delete @click="ask(window.id)" />
          </div>
        </div>
        <!-- A removal is asked again where the window stands, as a step its row grows. -->
        <div v-if="asked === window.id" class="flex flex-wrap items-center gap-2 border-s-2 border-warning ps-3 text-sm text-toned" role="group" :aria-label="$t('agents.message.peak_delete_confirm')" data-peak-asking>
          <span class="min-w-0 break-words">{{ $t("agents.message.peak_delete_confirm") }}</span>
          <div class="ms-auto flex shrink-0 items-center gap-2">
            <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="removing" @click="asked = null" />
            <UButton :label="$t('common.action.delete')" color="error" variant="outline" :loading="removing" data-peak-delete-confirm @click="void remove(window)" />
          </div>
          <p v-if="failed !== ''" role="alert" class="w-full break-words text-error">{{ failed }}</p>
        </div>
      </li>
    </ul>
    <div class="flex justify-end">
      <UButton color="neutral" variant="outline" icon="i-material-symbols-add" :label="$t('agents.action.peak_add')" data-peak-add @click="dialog?.openAdd()" />
    </div>

    <PeakHoursDialog ref="dialog" :provider="props.provider.name" :provider-label="props.provider.label" @saved="saved" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useBackClose } from "bmo-ui/app/domain/layers";

import { ISO_WEEKDAYS, endsNextDay, koreanTimes } from "~/domain/peak-hours";

import type { PeakHoursView, ProviderView } from "#shared/axes";

const props = defineProps<{ provider: ProviderView }>();
// The provider's windows as they stand after a change.
const emit = defineEmits<{ changed: [peakHours: PeakHoursView[]] }>();
const { t } = useI18n();

const dialog = ref<{ openAdd: () => void; openEdit: (window: PeakHoursView) => void } | null>(null);
// The window whose removal is being asked, and whether it is on its way.
const asked = ref<number | null>(null);
const removing = ref(false);
const failed = ref("");

function ask(id: number): void {
  asked.value = id;
  failed.value = "";
}

useBackClose(computed(() => asked.value !== null), () => (asked.value = null));

function line(days: number[], starts: string, ends: string, nextDay: boolean): string {
  const words = ISO_WEEKDAYS.filter((one) => days.includes(one.day)).map((one) => t(one.label)).join(", ");

  return t(nextDay ? "agents.status.peak_time_next_day" : "agents.status.peak_time", { days: words, starts, ends });
}

function summary(window: PeakHoursView): string {
  return line(window.days, window.starts, window.ends, endsNextDay(window));
}

function korean(window: PeakHoursView): string | null {
  const held = koreanTimes(window);

  return held === null ? null : t("agents.status.peak_korean", { time: line(held.days, held.starts, held.ends, held.nextDay) });
}

function saved(window: PeakHoursView): void {
  const held = props.provider.peakHours;

  emit("changed", held.some((one) => one.id === window.id) ? held.map((one) => (one.id === window.id ? window : one)) : [...held, window]);
}

async function remove(window: PeakHoursView): Promise<void> {
  removing.value = true;
  failed.value = "";
  try {
    await $fetch(`/api/providers/${encodeURIComponent(props.provider.name)}/peak-hours/${window.id}`, { method: "DELETE" });
    asked.value = null;
    emit("changed", props.provider.peakHours.filter((one) => one.id !== window.id));
  } catch (error) {
    failed.value = failureText(error, t("common.error.save_failed"));
  } finally {
    removing.value = false;
  }
}
</script>
