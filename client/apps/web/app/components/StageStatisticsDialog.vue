<template>
  <!-- How long the jobs' stages took (docs/web.md, 「Stage time statistics」): a part for each kind of stage, its
       whole first and then each role and model that ran it. Read each time the dialog opens; what the last read
       answered stands while it is read again. -->
  <SettingsDialog v-model:open="open" :title="$t('agents.title.stage_statistics')">
    <FailedRead v-if="statistics === null && failure !== null" :message="failure" :reading="reading" @retry="void read()" />
    <ContentSkeleton v-else-if="statistics === null" :rows="4" listClass="flex flex-col gap-2" :label="$t('agents.status.statistics_loading')">
      <SkeletonBar class="h-10 w-full sm:h-5" />
    </ContentSkeleton>
    <EmptyState v-else-if="statistics.since === null" :text="$t('agents.status.no_statistics')" />
    <template v-else>
      <p class="text-sm text-muted tabular-nums" data-statistics-scope>{{ $t("agents.label.statistics_scope", { n: countText(statistics.jobs), at: formatStamp(statistics.since) }) }}</p>
      <section v-for="kind in kinds" :key="kind.key" class="flex min-w-0 flex-col gap-2" data-statistics-kind>
        <h3 class="text-sm font-medium text-muted">{{ kind.title }}</h3>
        <ul class="flex min-w-0 flex-col gap-2">
          <li v-for="(row, at) in kind.rows" :key="row.name" class="flex min-w-0 flex-col text-sm sm:flex-row sm:items-baseline sm:gap-3" data-statistics-row>
            <span class="min-w-0 break-words text-highlighted sm:flex-1" :class="at === 0 ? 'font-medium' : ''">{{ row.name }}</span>
            <span class="flex flex-wrap justify-end gap-x-1 text-muted tabular-nums sm:flex-nowrap sm:gap-x-3">
              <span class="sm:w-14 sm:text-end">{{ row.count }}</span>
              <span aria-hidden="true" class="sm:hidden">·</span>
              <span class="sm:w-32 sm:text-end">{{ row.total }}</span>
              <span aria-hidden="true" class="sm:hidden">·</span>
              <span class="sm:w-32 sm:text-end">{{ row.average }}</span>
            </span>
          </li>
        </ul>
      </section>
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { stageKindText } from "~/domain/job-stages";
import { countText } from "~/domain/numbers";
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, spanClock } from "bmo-ui/app/domain/time";
import { shortModel } from "#shared/model-short";

import type { StageStatistics, StageTime } from "#shared/types";

interface Row {
  name: string;
  count: string;
  total: string;
  average: string;
}

const open = defineModel<boolean>("open", { default: false });
const { t } = useI18n();

const statistics = ref<StageStatistics | null>(null);
const failure = ref<string | null>(null);
const reading = ref(false);

async function read(): Promise<void> {
  reading.value = true;

  try {
    statistics.value = await $fetch<StageStatistics>("/api/stage-statistics");
    failure.value = null;
  } catch (error) {
    failure.value = failureText(error, t("agents.error.statistics_failed"));
  } finally {
    reading.value = false;
  }
}

watch(
  open,
  (standing) => {
    if (standing) void read();
  },
  { immediate: true }
);

function rowOf(name: string, time: StageTime): Row {
  return {
    name,
    count: t("agents.label.statistics_count", { n: countText(time.stages) }),
    total: t("agents.label.statistics_total", { time: spanClock(t, time.seconds) }),
    average: t("agents.label.statistics_average", { time: spanClock(t, time.average) })
  };
}

// Each kind's whole first, then each role and model that ran it.
const kinds = computed(() =>
  (statistics.value?.kinds ?? []).map((kind) => ({
    key: kind.key,
    title: stageKindText(t, kind.key),
    rows: [
      rowOf(t("agents.label.statistics_whole"), kind),
      ...kind.seats.map((seat) => rowOf([seat.role, seat.model === null ? null : shortModel(seat.model)].filter((part) => part !== null).join(" · ") || "—", seat))
    ]
  }))
);
</script>
