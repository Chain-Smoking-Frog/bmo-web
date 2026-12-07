<template>
  <!-- Every credential a road may name, read whole (docs/web.md, 「System and organisation」, the supply tab): the
       reader's own rows' without a unit, a unit's declarations' with one, each by its label, its kind, its owner,
       its state and, for a person, the source their supply order keeps them off. It changes nothing; a unit the reader
       does not head draws nothing. A key's label already names its kind, so only a Claude account's stands beside
       it. -->
  <SettingsGroup v-if="!withheld" :title="$t('supply.title.credentials')" data-supply-credentials>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
      <div class="flex min-w-0 flex-col gap-1 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonLine width="w-1/2" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="void read()" />
    </div>

    <EmptyState v-else-if="view.items.length === 0" :text="$t('supply.label.credentials_none')" />

    <div v-else class="flex flex-col divide-y divide-default">
      <SettingsRow v-for="one in view.items" :key="one.reference" :label="credentialLabel(t, one, numbers)" :data-supply-credential="one.reference">
        <template #description>
          <span class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
            <span v-if="one.provider === CLAUDE_CODE" class="text-muted">{{ credentialKind(t, one) }}</span>
            <span class="text-muted">{{ credentialOwner(t, one) }}</span>
            <span :class="credentialState(t, one).tone" data-supply-credential-state>{{ credentialState(t, one).label }}</span>
            <span v-if="one.closed && one.state === 'open'" class="text-muted" data-supply-credential-closed>{{ credentialReason(t, one) }}</span>
          </span>
        </template>
      </SettingsRow>
    </div>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { CLAUDE_CODE, credentialKind, credentialLabel, credentialNumbers, credentialOwner, credentialReason, credentialState } from "~/domain/credentials";

import type { CredentialsView } from "#shared/credentials";

interface Props {
  // The unit whose declarations' credentials are read; none for the reader's own rows'.
  unit?: number | null;
}

const props = withDefaults(defineProps<Props>(), { unit: null });

const { t } = useI18n();
const view = ref<CredentialsView | null>(null);
const failure = ref("");
const reading = ref(false);
// Whether the reader heads no unit the read names, so the group stands for nobody else.
const withheld = ref(false);

const numbers = computed(() => (view.value === null ? new Map<string, number>() : credentialNumbers(view.value.items, view.value.holder)));

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<CredentialsView>("/api/credentials", { query: props.unit === null ? {} : { unit: props.unit } });
    withheld.value = false;
  } catch (error) {
    view.value = null;
    withheld.value = (error as { statusCode?: number }).statusCode === 403;
    failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

watch(
  () => props.unit,
  () => {
    view.value = null;
    void read();
  }
);

onMounted(() => void read());
</script>
