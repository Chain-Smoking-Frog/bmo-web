<template>
  <!-- The machines of the people standing in the unit chosen or under it, read-only (docs/web.md,
       「System and organisation」, its chart's organisation nodes): each row one the reader holds `admin` on. It stands for
       the head of the unit, whom the account service lets read its people; anyone else is told they may not read
       them. -->
  <SettingsGroup data-unit-machines>
    <EmptyState v-if="absent" :text="$t('organization.label.unit_machines_forbidden')" data-unit-machines-forbidden />
    <FailedRead v-else-if="machines.failure.value !== ''" :message="machines.failure.value" :reading="machines.reading.value" data-unit-machines-failed @retry="machines.read" />
    <ContentSkeleton v-else-if="machines.data.value === null" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('organization.status.unit_machines_loading')">
      <div class="flex items-center gap-3 py-3">
        <SkeletonLine width="w-1/3" />
      </div>
    </ContentSkeleton>
    <EmptyState v-else-if="machines.data.value.length === 0" :text="$t('organization.label.unit_machines_none')" data-unit-machines-none />
    <MachineTable v-else :rows="machines.data.value" with-person />
  </SettingsGroup>
</template>

<script setup lang="ts">
import { groupRead } from "~/domain/group-read";

import type { UnitMachineRow } from "#shared/person-machine";

const props = defineProps<{ unit: number }>();

const { t } = useI18n();

const absent = ref(false);

const machines = groupRead(async () => {
  try {
    return await $fetch<UnitMachineRow[]>(`/api/organization/units/${props.unit}/machines`);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;

    absent.value = true;

    return [];
  }
}, t("organization.error.unit_machines_failed"));

onMounted(() => void machines.read());
</script>
