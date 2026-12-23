<template>
  <!-- What services asked of one another (docs/web.md, 「System and organisation」, the apps tab): each request with why
       the service asks it and where it stands, allowed or taken back at its row's end. -->
  <SettingsGroup :title="$t('service_requests.title.list')">
    <ContentSkeleton v-if="rows === null && failure === ''" :rows="2" listClass="flex flex-col divide-y divide-default" :label="$t('service_requests.status.loading')">
      <div class="flex items-center gap-3 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/4" />
          <SkeletonLine width="w-1/2" />
          <SkeletonLine width="w-2/3" />
          <SkeletonLine width="w-1/5" />
        </div>
        <SkeletonBar class="ms-auto h-8 w-16 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <FailedRead v-else-if="rows === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />

    <EmptyState v-else-if="rows.length === 0" class="py-3" data-requests-none :text="$t('service_requests.label.none')" />

    <template v-else>
      <div v-for="row in rows" :key="keyOf(row)" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" :data-request-row="keyOf(row)">
        <div class="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <span class="break-all text-highlighted">{{ row.service }}</span>
          <div v-if="row.added || row.actsForPeople" class="flex flex-wrap items-center gap-2">
            <UBadge v-if="row.added" color="primary" variant="subtle" size="sm" :label="$t('service_requests.label.added')" />
            <UBadge v-if="row.actsForPeople" color="warning" variant="subtle" size="sm" :label="$t('service_requests.label.acts_for_people')" />
          </div>
          <code class="break-all text-sm text-toned">{{ row.relation }} {{ row.object }}</code>
          <span class="break-words text-sm text-muted">{{ row.why }}</span>
          <span class="flex items-center gap-1 break-keep text-sm text-muted" data-request-state>
            <UIcon :name="STATE_ICONS[row.state]" class="size-4 shrink-0" />
            <span class="min-w-0">{{ stateLine(row) }}</span>
          </span>
        </div>

        <div class="ms-auto flex shrink-0 items-center gap-2">
          <UButton
            v-if="row.state === 'waiting' || row.state === 'refused'"
            size="sm"
            :label="$t('service_requests.action.allow')"
            :loading="busy === `allow:${keyOf(row)}`"
            :disabled="busy !== null"
            data-request-allow
            @click="void decide(row, true)"
          />
          <UButton
            v-if="row.state === 'waiting' || row.state === 'given'"
            size="sm"
            color="neutral"
            variant="outline"
            :label="$t('service_requests.action.take_back')"
            :loading="busy === `take:${keyOf(row)}`"
            :disabled="busy !== null"
            data-request-take-back
            @click="void decide(row, false)"
          />
        </div>

        <p v-if="refusals[keyOf(row)]" role="alert" class="basis-full text-sm text-error">{{ refusals[keyOf(row)] }}</p>
      </div>
    </template>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";

import type { ServiceRequest, ServiceRequestState } from "#shared/service-requests";

const STATE_ICONS: Record<ServiceRequestState, string> = {
  waiting: "i-material-symbols-schedule-outline",
  closed: "i-material-symbols-lock-outline",
  refused: "i-material-symbols-block",
  given: "i-material-symbols-check-circle-outline"
};

const STATE_WORDS: Record<ServiceRequestState, string> = {
  waiting: "service_requests.status.waiting",
  closed: "service_requests.status.closed",
  refused: "service_requests.status.refused",
  given: "service_requests.status.given"
};

const { t } = useI18n();

const rows = ref<ServiceRequest[] | null>(null);
const failure = ref("");
const reading = ref(false);
// The decision being saved, as `allow:` or `take:` and its row's key.
const busy = ref<string | null>(null);
const refusals = ref<Record<string, string>>({});

function keyOf(row: ServiceRequest): string {
  return `${row.service} ${row.relation} ${row.object}`;
}

function stateLine(row: ServiceRequest): string {
  const asked = t("service_requests.status.asked", { time: formatStamp(row.firstAt / 1000) });
  const line = `${t(STATE_WORDS[row.state])} · ${asked}`;

  return row.named ? `${line} · ${t("service_requests.status.named")}` : line;
}

async function read(): Promise<void> {
  reading.value = true;

  try {
    rows.value = await $fetch<ServiceRequest[]>("/api/organization/platform/service-requests");
    failure.value = "";
  } catch (error) {
    if (rows.value === null) failure.value = failureText(error, t("service_requests.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());

async function decide(row: ServiceRequest, allowed: boolean): Promise<void> {
  const key = keyOf(row);

  busy.value = `${allowed ? "allow" : "take"}:${key}`;
  refusals.value = { ...refusals.value, [key]: "" };

  try {
    await $fetch("/api/organization/platform/service-requests", { method: "PUT", body: { service: row.service, relation: row.relation, object: row.object, allowed } });
  } catch (error) {
    refusals.value = { ...refusals.value, [key]: failureText(error, t("service_requests.error.failed")) };
  } finally {
    await read();
    busy.value = null;
  }
}
</script>
