<template>
  <!-- The nodes the unit chosen holds, or the machines of its people, each a tab of the chart page (docs/web.md,
       「System and organisation」): the unit the tree chooses, the company itself where none is. -->
  <div v-if="unit > 0" class="flex flex-col gap-4">
    <OrganizationUnitNodes v-if="part === 'nodes'" :unit="unit" />
    <OrganizationUnitMachines v-else :key="unit" :unit="unit" />
  </div>
</template>

<script setup lang="ts">
import { UNIT_KEY } from "~/domain/organization";

import type { Organization } from "~/domain/organization";

const props = withDefaults(defineProps<{ company?: Organization; part: "nodes" | "machines" }>(), { company: undefined });

const route = useRoute();

const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : (props.company?.id ?? 0);
});
</script>
