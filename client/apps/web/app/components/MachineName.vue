<template>
  <!-- A machine's name with what stands of it: its connection, the default and co-owned marks and its kind. -->
  <span class="flex min-w-0 flex-wrap items-center gap-2" :data-machine-row="props.item.node ?? props.item.key" :data-machine-bound="props.item.bound ? '' : undefined">
    <span class="min-w-0 break-words" :title="props.item.node ?? undefined" data-machine-name>{{ props.item.name }}</span>
    <UBadge :color="props.item.state.color" variant="subtle" size="sm" :label="$t(props.item.state.label)" :data-machine-state="props.item.state.key" />
    <UBadge v-if="props.item.default" color="primary" variant="subtle" size="sm" :label="$t('machines.label.default_node')" data-machine-default-state />
    <UBadge v-if="props.item.coOwned" color="neutral" variant="subtle" size="sm" :label="$t('machines.label.co_owned')" data-machine-co-owned-state />
    <UBadge v-if="props.item.kind !== null" color="neutral" variant="subtle" size="sm" :label="$t(KIND_LABELS[props.item.kind])" data-machine-kind />
  </span>
</template>

<script setup lang="ts">
import type { MachineItem } from "~/domain/machine-unlink";
import type { MachineKind } from "@web/server-client";

const props = defineProps<{ item: MachineItem }>();

// How the machine is connected, in the pack's words.
const KIND_LABELS: Readonly<Record<MachineKind, string>> = {
  desktop: "machines.label.desktop",
  installed: "machines.label.installed"
};
</script>
