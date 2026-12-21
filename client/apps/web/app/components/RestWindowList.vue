<template>
  <!-- Windows of automatic rest hours as a settings screen lists them: each as its zone writes it and as Korea's clock
       reads it, changed, and removed after asking in its own row. -->
  <EmptyState v-if="props.windows.length === 0" data-peak-none :text="$t('agents.status.peak_none')" />
  <ul v-else class="flex min-w-0 flex-col gap-2">
    <li v-for="(window, at) in props.windows" :key="at" class="flex min-w-0 flex-col gap-2" :data-peak-window="at">
      <div class="flex min-w-0 items-start gap-2">
        <div class="flex min-w-0 flex-1 flex-col text-sm">
          <span class="break-words tabular-nums text-highlighted" data-peak-time>{{ line(window.days, window.starts, window.ends, endsNextDay(window)) }}</span>
          <span class="break-all text-muted" data-peak-zone>{{ window.timezone }}</span>
          <span v-if="korean(window) !== null" class="break-words tabular-nums text-muted" data-peak-korean>{{ korean(window) }}</span>
        </div>
        <div class="flex shrink-0 gap-1">
          <IconButton size="sm" icon="i-material-symbols-edit-outline" :label="$t('agents.aria.peak_edit', { time: summary(window) })" :disabled="props.disabled" data-peak-edit @click="emit('edit', at)" />
          <IconButton size="sm" icon="i-material-symbols-delete-outline" :label="$t('agents.aria.peak_delete', { time: summary(window) })" :disabled="props.disabled" data-peak-delete @click="ask(at)" />
        </div>
      </div>
      <!-- A removal is asked again where the window stands, as a step its row grows. -->
      <div v-if="asked === at" class="flex flex-wrap items-center gap-2 border-s-2 border-warning ps-3 text-sm text-toned" role="group" :aria-label="$t('agents.message.peak_delete_confirm')" data-peak-asking>
        <span class="min-w-0 break-words">{{ $t("agents.message.peak_delete_confirm") }}</span>
        <div class="ms-auto flex shrink-0 items-center gap-2">
          <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="removing" @click="asked = null" />
          <UButton :label="$t('common.action.delete')" color="error" variant="outline" :loading="removing" data-peak-delete-confirm @click="void confirmed(at)" />
        </div>
        <p v-if="failed !== ''" role="alert" class="w-full break-words text-error">{{ failed }}</p>
      </div>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useBackClose } from "bmo-ui/app/domain/layers";

import { ISO_WEEKDAYS, endsNextDay, koreanTimes } from "~/domain/peak-hours";

import type { RestWindowView } from "#shared/rest-hours";

const props = defineProps<{ windows: RestWindowView[]; remove: (at: number) => Promise<void>; disabled?: boolean }>();
const emit = defineEmits<{ edit: [at: number] }>();
const { t } = useI18n();

// The window whose removal is being asked, and whether it is on its way.
const asked = ref<number | null>(null);
const removing = ref(false);
const failed = ref("");

function ask(at: number): void {
  asked.value = at;
  failed.value = "";
}

useBackClose(computed(() => asked.value !== null), () => (asked.value = null));
// A question names its row by place, so a list written anew drops it.
watch(() => props.windows, () => (asked.value = null));

function line(days: number[], starts: string, ends: string, nextDay: boolean): string {
  const words = ISO_WEEKDAYS.filter((one) => days.includes(one.day)).map((one) => t(one.label)).join(", ");

  return t(nextDay ? "agents.status.peak_time_next_day" : "agents.status.peak_time", { days: words, starts, ends });
}

function summary(window: RestWindowView): string {
  return line(window.days, window.starts, window.ends, endsNextDay(window));
}

function korean(window: RestWindowView): string | null {
  const held = koreanTimes(window);

  return held === null ? null : t("agents.status.peak_korean", { time: line(held.days, held.starts, held.ends, held.nextDay) });
}

async function confirmed(at: number): Promise<void> {
  removing.value = true;
  failed.value = "";
  try {
    await props.remove(at);
    asked.value = null;
  } catch (error) {
    failed.value = failureText(error, t("common.error.save_failed"));
  } finally {
    removing.value = false;
  }
}
</script>
