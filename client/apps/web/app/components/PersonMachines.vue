<template>
  <!-- One person's machines tab, read-only (docs/web.md, 「System and organisation」, the people tab): the machine their
       account is bound to once and agency's records of their other nodes, each row one the reader holds `admin` on. The
       machine dialog in the management menu stays where they are changed. -->
  <section class="flex min-w-0 flex-col" :aria-label="$t('roster.label.machine')">
    <FailedRead v-if="machines.failure.value !== ''" class="px-4 py-3" :message="machines.failure.value" :reading="machines.reading.value" @retry="machines.read" />
    <ContentSkeleton v-else-if="machines.data.value === null" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('roster.status.machines_loading')">
      <div class="flex items-center gap-3 px-4 py-3">
        <SkeletonLine width="w-1/3" />
      </div>
    </ContentSkeleton>
    <EmptyState v-else-if="machines.data.value.length === 0" class="px-4 py-3" :text="$t('roster.label.no_machines')" />

    <MachineTable v-else :rows="machines.data.value" />
  </section>
</template>

<script setup lang="ts">
import { groupRead } from "~/domain/group-read";
import { personBase } from "~/domain/person-panes";

import type { PersonPaneProps } from "~/domain/person-panes";
import type { PersonMachineRow } from "#shared/person-machine";

const props = defineProps<PersonPaneProps>();

const { t } = useI18n();

const machines = groupRead(() => $fetch<PersonMachineRow[]>(`${personBase(props.user)}/machines`), t("roster.error.machines_read_failed"));

onMounted(() => void machines.read());
</script>
