<template>
  <!-- A provider's peak hours, in its settings (docs/web.md, 「System and organisation」, the providers tab; the agency's
       docs/peak-hours.md): each window as its zone writes it and as Korea's clock reads it, added, changed, and removed
       after asking, each taking effect by itself. -->
  <div class="flex min-w-0 flex-col gap-2" :data-peak-hours="props.provider.name">
    <span class="text-sm font-medium text-highlighted">{{ $t("agents.label.peak_hours") }}</span>
    <p v-if="props.provider.peakHours.length === 0" class="text-sm text-muted" data-peak-none>{{ $t("agents.status.peak_none") }}</p>
    <ul v-else class="flex min-w-0 flex-col gap-2">
      <li v-for="window in props.provider.peakHours" :key="window.id" class="flex min-w-0 items-start gap-2" :data-peak-window="window.id">
        <div class="flex min-w-0 flex-1 flex-col text-sm">
          <span class="break-words tabular-nums text-highlighted" data-peak-time>{{ line(window.days, window.starts, window.ends, endsNextDay(window)) }}</span>
          <span class="break-all text-muted" data-peak-zone>{{ window.timezone }}</span>
          <span v-if="korean(window) !== null" class="break-words tabular-nums text-muted" data-peak-korean>{{ korean(window) }}</span>
        </div>
        <div class="flex shrink-0 gap-1">
          <IconButton size="sm" icon="i-material-symbols-edit-outline" :label="$t('agents.aria.peak_edit', { time: summary(window) })" data-peak-edit @click="dialog?.openEdit(window)" />
          <IconButton size="sm" icon="i-material-symbols-delete-outline" :label="$t('agents.aria.peak_delete', { time: summary(window) })" :loading="removing === window.id" data-peak-delete @click="void remove(window)" />
        </div>
      </li>
    </ul>
    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>
    <div class="flex justify-end">
      <UButton color="neutral" variant="outline" icon="i-material-symbols-add" :label="$t('agents.action.peak_add')" data-peak-add @click="dialog?.openAdd()" />
    </div>

    <PeakHoursDialog ref="dialog" :provider="props.provider.name" :provider-label="props.provider.label" @saved="saved" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { ISO_WEEKDAYS, endsNextDay, koreanTimes } from "~/domain/peak-hours";

import type { PeakHoursView, ProviderView } from "#shared/axes";

const props = defineProps<{ provider: ProviderView }>();
// The provider's windows as they stand after a change.
const emit = defineEmits<{ changed: [peakHours: PeakHoursView[]] }>();
const { t } = useI18n();
const askFirst = useConfirm();

const dialog = ref<{ openAdd: () => void; openEdit: (window: PeakHoursView) => void } | null>(null);
const removing = ref<number | null>(null);
const failed = ref("");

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
  const taken = await askFirst({ title: t("agents.message.peak_delete_confirm"), item: `${summary(window)} · ${window.timezone}`, confirm: t("common.action.delete") });

  if (!taken) return;

  removing.value = window.id;
  failed.value = "";
  try {
    await $fetch(`/api/providers/${encodeURIComponent(props.provider.name)}/peak-hours/${window.id}`, { method: "DELETE" });
    emit("changed", props.provider.peakHours.filter((one) => one.id !== window.id));
  } catch (error) {
    failed.value = failureText(error, t("common.error.save_failed"));
  } finally {
    removing.value = null;
  }
}
</script>
