<template>
  <!-- Every job that carried the item, newest first, in whatever state the item stands, each pressed for its own log
       (docs/web.md, the TODO modal's job record). -->
  <section class="min-w-0 rounded-md border border-default p-3" :aria-label="$t('todo.title.job_record')" data-item-job-record>
    <p class="text-sm font-medium">{{ $t("todo.title.job_record") }}</p>

    <div v-if="props.jobs === undefined" class="mt-2 flex flex-col" aria-hidden="true">
      <div class="flex items-center gap-2 px-2.5 py-1.5">
        <USkeleton class="size-5 shrink-0 rounded-full" />
        <span class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
          <USkeleton class="my-0.5 h-4 w-32 sm:flex-none" />
          <USkeleton class="my-0.5 h-4 w-48 sm:ms-auto" />
        </span>
      </div>
    </div>

    <div v-else-if="props.jobs === null" class="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <p class="text-error">{{ $t("todo.status.unreadable") }}</p>
      <UButton size="sm" color="neutral" variant="subtle" :loading="props.reading" @click="emit('reread')">{{ $t("common.action.refresh") }}</UButton>
    </div>

    <p v-else-if="props.jobs.length === 0" class="mt-1 text-sm text-muted">{{ $t("todo.status.no_job_yet") }}</p>

    <ul v-else class="mt-2 flex flex-col">
      <li v-for="one in props.jobs" :key="one.job">
        <UTooltip :text="`${one.run} · ${one.agent}`">
          <UButton
            color="neutral"
            variant="ghost"
            block
            class="justify-start gap-2 text-start font-normal"
            :aria-label="`${$t('todo.action.job_log')} ${one.run}`"
            :data-item-job-line="one.job"
            @click="emit('open', one)"
          >
            <UIcon :name="STATES[one.state].icon" :class="['size-5 shrink-0', STATES[one.state].tone]" :aria-label="$t(STATES[one.state].label)" />
            <!-- Where the row is too narrow for both, the time stands under the name rather than cutting it. -->
            <span class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
              <span class="min-w-0 truncate sm:flex-1">
                <span class="text-highlighted tabular-nums">{{ one.run }}</span>
                <span class="text-muted"> · {{ one.agent }}</span>
              </span>
              <span class="shrink-0 text-muted tabular-nums">{{ formatStamp(one.startedAt) }} · {{ tookText(one) }}</span>
            </span>
          </UButton>
        </UTooltip>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { formatStamp, spanClock } from "bmo-ui/app/domain/time";

import type { ItemJob } from "#shared/types";

// `jobs` is undefined while the first read is out, null where it could not be read, and the item's jobs otherwise.
// `now` is the clock of the dialog this stands in, in epoch seconds, so a running job's time moves with it.
const props = defineProps<{ jobs: ItemJob[] | null | undefined; now: number; reading: boolean }>();
const emit = defineEmits<{ open: [job: ItemJob]; reread: [] }>();
const { t } = useI18n();

// How each state is marked: its icon, the icon's colour and turn, and the word it is read by.
const STATES: Record<ItemJob["state"], { icon: string; tone: string; label: string }> = {
  running: { icon: "i-material-symbols-progress-activity", tone: "animate-spin text-primary", label: "todo.status.job_running" },
  ended: { icon: "i-material-symbols-check-circle-outline", tone: "text-success", label: "todo.status.job_ended" },
  stopped: { icon: "i-material-symbols-stop-circle-outline", tone: "text-warning", label: "todo.status.job_stopped" }
};

// How long it ran, or has run so far, or how it stands where its end is not known.
function tookText(one: ItemJob): string {
  if (one.finishedAt !== null) return spanClock(t, Math.max(0, one.finishedAt - one.startedAt));

  return one.state === "running" ? spanClock(t, Math.max(0, props.now - one.startedAt)) : t(STATES[one.state].label);
}
</script>
