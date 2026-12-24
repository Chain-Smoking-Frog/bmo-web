<template>
  <!-- One person's supply tab, for a reader who manages their unit (docs/web.md, 「System and organisation」, the people
       tab): the providers their own credentials serve — names alone, never a credential — and the order resolved for
       them. -->
  <div class="flex flex-col gap-4">
    <ContentSkeleton v-if="view === null && failure === '' && unknown === ''" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
      </div>
    </ContentSkeleton>

    <p v-else-if="unknown !== ''" class="text-sm text-muted">{{ unknown }}</p>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>

    <template v-else>
      <SettingsGroup :title="$t('supply.label.personal')">
        <SettingsRow :label="$t('supply.label.providers')">
          <span class="text-sm text-highlighted">{{ view.providers.length === 0 ? $t('supply.label.personal_none') : view.providers.map((one) => providerLabel(t, one)).join(", ") }}</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup :title="$t('supply.title.sources')">
        <SettingsRow :label="$t('supply.label.resolved_order')">
          <span class="text-sm text-highlighted">{{ orderLine }}</span>
        </SettingsRow>
      </SettingsGroup>

      <SupplyCreditAllowance :path="`/api/organization/people/${encodeURIComponent(props.user)}/allowance`" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { providerLabel, sourceLabel } from "~/domain/supply";

import type { PersonPaneProps } from "~/domain/person-panes";
import type { SupplyUserView } from "#shared/supply";

// A person's supply, read where the tab first opens. The service answers this view to readers who manage the
// person's unit alone, and its refusal says the reason here. Where the deployment names no agency the read itself is
// refused, `no-agency`: the personal supply is not known here, and one line says so rather than the tab failing.
const props = defineProps<PersonPaneProps>();

const { t } = useI18n();

const view = ref<SupplyUserView | null>(null);
const failure = ref("");
const unknown = ref("");
const reading = ref(false);

const orderLine = computed(() => (view.value ?? { order: [] }).order.map((one) => sourceLabel(t, one)).join(" › "));

async function read(): Promise<void> {
  reading.value = true;
  unknown.value = "";

  try {
    view.value = await $fetch<SupplyUserView>(`/api/supply/user/${encodeURIComponent(props.user)}`);
    failure.value = "";
  } catch (error) {
    view.value = null;
    if ((error as { data?: { code?: string } }).data?.code === "no-agency") unknown.value = t("supply.error.no_agency");
    else failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());
</script>
