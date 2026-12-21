<template>
  <!-- The platform's Claude accounts on the supply tab with the platform chosen (docs/web.md, 「System and organisation」, the
       supply tab): those no person owns alone. The providers' keys stand on the providers tab. No key, token or credential
       is read here. -->
  <div class="flex flex-col gap-4" data-platform-credentials>
    <AgentsAccounts v-if="fallback.accounts.length > 0 || fallbackStatus === 'success'" :accounts="accounts" :reread="rereadFallback" :usage="accountsUsage" :names="names" :units="units ?? []" />
    <SettingsGroup v-else :title="$t('agents.title.accounts')">
      <FailedRead v-if="fallbackStatus === 'error'" class="py-3" :message="$t('agents.error.accounts_read_failed')" :reading="false" @retry="void rereadFallback()" />
      <ContentSkeleton v-else :rows="1" list-class="flex flex-col divide-y divide-default" :label="$t('agents.status.accounts_loading')">
        <div class="flex items-center gap-4 py-3"><SkeletonLine width="w-1/3" /></div>
      </ContentSkeleton>
    </SettingsGroup>
  </div>
</template>

<script setup lang="ts">
import { platformAccounts } from "~/domain/accounts";
import { emptyFallbackView } from "~/domain/agent-settings";
import { ORGANIZATION_UNITS_KEY } from "~/domain/organization";
import { useAccountNames } from "~/domain/nodes";
import { platformGroups } from "~/domain/usage";
import { useUsageRead } from "~/domain/usage-read";

import type { FallbackView } from "#shared/types";
import type { UsageFiguresRead } from "~/domain/usage";
import type { UnitRow } from "@web/server-client";

const { names } = useAccountNames();
// Every unit, as the organisation screen reads them for the administrator: what a platform account is given to.
const { data: units } = useNuxtData<UnitRow[]>(ORGANIZATION_UNITS_KEY);
const { data: fallback, refresh: refreshFallback, status: fallbackStatus } = useFetch<FallbackView>("/api/fallback", { key: "fallback", lazy: true, server: false, default: emptyFallbackView });

const accounts = computed(() => platformAccounts(fallback.value.accounts));

async function rereadFallback(): Promise<void> {
  await refreshFallback();
}

// What each of the platform's accounts has left, read under the title bar's panel's key: the platform's part of it,
// which the administrator alone is answered.
const { usage, now, initial } = useUsageRead();
const accountsUsage = computed<UsageFiguresRead>(() => ({ groups: platformGroups(usage.value), now: now.value, initial: initial.value }));
</script>
