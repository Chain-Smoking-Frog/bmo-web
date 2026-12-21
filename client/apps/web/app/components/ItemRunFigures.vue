<template>
  <!-- The item's last job, whether it runs or has ended (docs/web.md, the TODO modal's run record): its time, its tool
       calls and the tokens it wrote, and beside them when it started and when it ended. It stands on the line the run
       log is made of, as groups that are never parted: the figures hold together with their parts joined by a middle
       dot, and each stamp is a group of its own, so a wide place sets the whole of it on one line and a narrow one lets
       a whole group fall to the line under. Nothing is joined by a dot standing where a line ends. -->
  <div v-if="shown !== null" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted tabular-nums" data-item-job>
    <span class="flex items-center gap-2">
      <UIcon
        :name="shown.running ? 'i-material-symbols-progress-activity' : 'i-material-symbols-check-circle-outline'"
        class="size-4 shrink-0"
        :class="shown.running ? 'animate-spin text-primary motion-reduce:animate-none' : 'text-muted'"
      />
      <!-- The figures that change while the job runs turn only the characters that changed. -->
      <RollingSentence v-if="shown.ticking !== null" data-job-time :keypath="'agents.label.job_running'" :figures="{ time: shown.ticking }" />
      <span v-else data-job-time>{{ shown.took }}</span>
      <span aria-hidden="true">·</span>
      <RollingSentence data-job-tools :keypath="'agents.label.job_tools'" :figures="{ n: shown.tools }" />
      <span aria-hidden="true">·</span>
      <UTooltip :text="$t(CHIP_LABELS.tokens)">
        <span class="flex items-center gap-1" data-job-written>
          <UIcon :name="CHIP_ICONS.tokens" class="size-4 shrink-0" />
          <RollingNumber v-if="shown.written !== null" :value="shown.written.value" :text="shown.written.text" />
          <template v-else>{{ NOTHING }}</template>
        </span>
      </UTooltip>
    </span>
    <!-- A row of its own where the place is narrow, whatever it says, so the row kept for it before the read holds. -->
    <span class="flex w-full flex-wrap gap-x-3 sm:w-auto">
      <span v-for="part in split" :key="part" data-job-split>{{ part }}</span>
    </span>
    <span data-job-started>{{ shown.started }}</span>
    <span v-if="shown.ended !== null" data-job-ended>{{ shown.ended }}</span>
  </div>
  <!-- Before the item's runs are first read, the place the figures and their stamps will take: the same groups, each as
       a line of the same height, so nothing moves when they land. -->
  <SkeletonStatus v-else-if="props.job === undefined" as="div" class="flex flex-wrap items-center gap-x-3 gap-y-1" :label="$t('common.status.loading')" data-item-job-waiting>
    <SkeletonLine width="w-56" />
    <SkeletonLine width="w-56 sm:w-32" />
    <SkeletonLine width="w-40" />
    <SkeletonLine v-if="!props.running" width="w-40" />
  </SkeletonStatus>
</template>

<script setup lang="ts">
import { formatStamp } from "bmo-ui/app/domain/time";

import { CHIP_ICONS, CHIP_LABELS } from "~/domain/chips";
import { jobLineView, writtenTokens } from "~/domain/job-line";
import { usePolling } from "~/domain/polling";
import { timeSplit } from "~/domain/stage-figures";
import { uptimeClock } from "~/domain/status";
import { tokenText } from "~/domain/usage";

import type { ItemJob, JobLine } from "#shared/types";

interface Props {
  // The item's last job as its runs read it; none where no job of it ran, and undefined before its runs are read.
  job: JobLine | null | undefined;
  // Whether the item runs now, which says which stamps the place is kept for before the job is read.
  running: boolean;
  // What that job worked and waited for agents; none where its runs do not say.
  times?: Pick<ItemJob, "worked" | "waited"> | null;
}

const props = defineProps<Props>();
const { t } = useI18n();
const NOTHING = "—";
const clock = ref(Math.floor(Date.now() / 1000));

// A running job's time ticks between reads; an ended job's stands still.
usePolling(() => {
  if (props.job?.finishedAt === null) clock.value = Math.floor(Date.now() / 1000);
}, 1000);

// Where the runs say neither, the worked time reads as unread.
const split = computed(() => {
  const said = timeSplit(t, props.times?.worked ?? null, props.times?.waited ?? null);

  return said.length > 0 ? said : [t("todo.label.step_time", { time: NOTHING })];
});

const shown = computed(() => {
  const job = props.job;

  if (job === null || job === undefined) return null;

  const running = job.finishedAt === null;
  const written = writtenTokens(job);

  return {
    running,
    ticking: running ? { value: clock.value - job.startedAt, text: uptimeClock(clock.value - job.startedAt) } : null,
    took: running ? null : jobLineView(t, job, clock.value).time,
    tools: job.tools,
    written: written === null ? null : { value: written, text: tokenText(written) },
    started: t("todo.label.job_started_at", { time: formatStamp(job.startedAt) }),
    ended: job.finishedAt === null ? null : t("todo.label.job_ended_at", { time: formatStamp(job.finishedAt) })
  };
});
</script>
