<template>
  <!-- The sign-in record section (docs/web.md, 「Settings」): the newest sign-ins tried on the reader's account, each by
       its outcome, when, the browser and a coarse address, a failed one in the error colour. -->
  <div class="flex flex-col gap-6" data-sign-ins>
    <SkeletonStatus v-if="view === null && failure === ''" class="py-3" :label="$t('security.message.loading')">
      <div class="flex flex-col gap-4">
        <SkeletonBar class="block h-4 w-40" />
        <SkeletonBar class="block h-4 w-32" />
      </div>
    </SkeletonStatus>
    <FailedRead v-else-if="view === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />
    <div v-else data-tries>
      <SettingsList :rows="view.tries" :columns="columns" :row-key="(one: TryView) => `${one.at} ${one.userAgent} ${one.address}`" :fields="fields" :empty="$t('security.label.no_tries')" :loading-label="$t('security.message.loading')">
        <template #title="{ row }"><span :class="failedTry(row.outcome) ? 'text-error' : ''">{{ $t(outcomeKey(row.outcome)) }}</span></template>
        <template #sub="{ row }"><span class="tabular-nums">{{ stamp(row.at) }} · {{ browserLine(t, row.userAgent) }} · {{ coarseAddress(row.address) }}</span></template>
        <template #outcome-cell="{ row }"><span :class="failedTry(row.original.outcome) ? 'text-error' : ''">{{ $t(outcomeKey(row.original.outcome)) }}</span></template>
      </SettingsList>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { TryView } from "#shared/account-security";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import { coarseAddress, failedTry, outcomeKey } from "#shared/account-security";
import { browserLine, useOwnSecurity } from "~/domain/account-security";

const { t } = useI18n();

const { view, failure, reading, read } = useOwnSecurity(t);

function stamp(at: number): string {
  return formatStamp(toUnixSeconds(at));
}

onMounted(() => void read());

const columns = computed<SettingsColumn<TryView>[]>(() => [
  { id: "outcome", header: t("settings.label.col_outcome"), ceiling: 200 },
  { id: "when", header: t("settings.label.col_time"), accessorFn: (one: TryView) => stamp(one.at) },
  { id: "browser", header: t("settings.label.col_browser"), accessorFn: (one: TryView) => browserLine(t, one.userAgent), ceiling: 200 },
  { id: "address", header: t("settings.label.col_address"), accessorFn: (one: TryView) => coarseAddress(one.address) }
]);
const fields = (one: TryView): SearchField[] => [t(outcomeKey(one.outcome)), browserLine(t, one.userAgent), coarseAddress(one.address)].map((text) => ({ label: "", text, shown: true }));
</script>
