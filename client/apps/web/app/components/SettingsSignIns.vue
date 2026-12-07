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
    <SettingsGroup v-else data-tries>
      <SettingsRow v-for="(one, index) in view.tries" :key="index" :label="$t(outcomeKey(one.outcome))">
        <template #description>
          <span class="text-sm tabular-nums" :class="failedTry(one.outcome) ? 'text-error' : 'text-muted'">{{ stamp(one.at) }} · {{ browserLine(t, one.userAgent) }} · {{ coarseAddress(one.address) }}</span>
        </template>
      </SettingsRow>
      <EmptyState v-if="view.tries.length === 0" class="py-3" :text="$t('security.label.no_tries')" />
    </SettingsGroup>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import { coarseAddress, failedTry, outcomeKey } from "#shared/account-security";
import { browserLine } from "~/domain/account-security";

import type { OwnSecurity } from "#shared/account-security";

const { t } = useI18n();

const view = ref<OwnSecurity | null>(null);
const failure = ref("");
const reading = ref(false);

function stamp(at: number): string {
  return formatStamp(toUnixSeconds(at));
}

async function read(): Promise<void> {
  reading.value = true;

  try {
    view.value = await $fetch<OwnSecurity>("/api/account/security");
    failure.value = "";
  } catch (error) {
    if (view.value === null) failure.value = failureText(error, t("security.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());
</script>
