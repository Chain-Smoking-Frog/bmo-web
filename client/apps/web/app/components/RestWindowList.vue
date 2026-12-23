<template>
  <!-- Windows of automatic rest hours as a settings screen lists them: each with the providers it is for, as its zone
       writes it and as Korea's clock reads it, changed, and removed after asking in its own row. A default one is
       only read. -->
  <EmptyState v-if="props.windows.length === 0" data-peak-none :text="$t('agents.status.peak_none')" />
  <ul v-else class="flex min-w-0 flex-col gap-2">
    <li v-for="window in props.windows" :key="window.id" class="flex min-w-0 flex-col gap-2" :data-peak-window="window.id">
      <div class="flex min-w-0 items-start gap-2">
        <div class="flex min-w-0 flex-1 flex-col text-sm">
          <span class="break-words text-highlighted">
            <span data-peak-providers>{{ providersLine(window) }}</span>
            <span v-if="window.isDefault" class="ms-1 text-muted" data-rest-default>{{ $t("own_agents.label.rest_default") }}</span>
          </span>
          <span class="break-words tabular-nums text-highlighted" data-peak-time>{{ line(window.days, window.starts, window.ends, endsNextDay(window)) }}</span>
          <span class="break-all text-muted" data-peak-zone>{{ window.timezone }}</span>
          <span v-if="korean(window) !== null" class="break-words tabular-nums text-muted" data-peak-korean>{{ korean(window) }}</span>
        </div>
        <div v-if="!window.isDefault" class="flex shrink-0 gap-1">
          <IconButton size="sm" icon="i-material-symbols-edit-outline" :label="$t('agents.aria.peak_edit', { time: summary(window) })" :disabled="props.disabled" data-peak-edit @click="emit('edit', window)" />
          <IconButton size="sm" icon="i-material-symbols-delete-outline" :label="$t('agents.aria.peak_delete', { time: summary(window) })" :disabled="props.disabled" data-peak-delete @click="ask(window.id)" />
        </div>
      </div>
      <!-- A removal is asked again where the window stands, as a step its row grows. -->
      <div v-if="asked === window.id" class="flex flex-wrap items-center gap-2 border-s-2 border-warning ps-3 text-sm text-toned" role="group" :aria-label="question(window)" data-peak-asking>
        <span class="min-w-0 break-words">{{ question(window) }}</span>
        <div class="ms-auto flex shrink-0 items-center gap-2">
          <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="removing" @click="asked = null" />
          <UButton :label="$t('common.action.delete')" color="error" variant="outline" :loading="removing" data-peak-delete-confirm @click="void confirmed(window)" />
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

import type { RestRow } from "~/domain/peak-hours";
import type { RestProviderView, RestWindowView } from "#shared/rest-hours";

const props = defineProps<{ windows: RestRow[]; providers: RestProviderView[]; remove: (window: RestRow) => Promise<void>; disabled?: boolean }>();
const emit = defineEmits<{ edit: [window: RestRow] }>();
const { t } = useI18n();

// The window whose removal is being asked, and whether it is on its way.
const asked = ref<number | null>(null);
const removing = ref(false);
const failed = ref("");

function ask(id: number): void {
  asked.value = id;
  failed.value = "";
}

useBackClose(computed(() => asked.value !== null), () => (asked.value = null));
// A list written anew drops the question.
watch(() => props.windows, () => (asked.value = null));

function line(days: number[], starts: string, ends: string, nextDay: boolean): string {
  const words = ISO_WEEKDAYS.filter((one) => days.includes(one.day)).map((one) => t(one.label)).join(", ");

  return t(nextDay ? "agents.status.peak_time_next_day" : "agents.status.peak_time", { days: words, starts, ends });
}

const named = (names: string[]): string => names.map((name) => props.providers.find((one) => one.name === name)?.label ?? name).join(", ");

function providersLine(window: RestRow): string {
  if (window.providers !== null) return named(window.providers);
  if (window.except === undefined || window.except.length === 0) return t("agents.label.peak_every_provider");

  return t("agents.status.peak_every_except", { names: named(window.except) });
}

// What an edit and a delete are named by: two windows of the same hours differ in their providers.
function summary(window: RestRow): string {
  return `${providersLine(window)} · ${line(window.days, window.starts, window.ends, endsNextDay(window))}`;
}

const question = (window: RestRow): string => t("agents.message.peak_delete_confirm", { providers: providersLine(window) });

function korean(window: RestWindowView): string | null {
  const held = koreanTimes(window);

  return held === null ? null : t("agents.status.peak_korean", { time: line(held.days, held.starts, held.ends, held.nextDay) });
}

async function confirmed(window: RestRow): Promise<void> {
  removing.value = true;
  failed.value = "";
  try {
    await props.remove(window);
    asked.value = null;
  } catch (error) {
    failed.value = failureText(error, t("common.error.save_failed"));
  } finally {
    removing.value = false;
  }
}
</script>
