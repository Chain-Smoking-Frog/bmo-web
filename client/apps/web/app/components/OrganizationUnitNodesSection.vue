<template>
  <!-- The nodes the unit chosen holds, a section of the chart page (docs/web.md, 「System and organisation」): the unit
       the tree chooses, the company itself where none is. -->
  <OrganizationUnitNodes v-if="unit > 0" :unit="unit" />
</template>

<script setup lang="ts">
import { UNIT_KEY } from "~/domain/organization";

import type { Organization } from "~/domain/organization";

const props = withDefaults(defineProps<{ company?: Organization }>(), { company: undefined });

const route = useRoute();

const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : (props.company?.id ?? 0);
});
</script>
