<template>
  <!-- The supply page's logins-and-keys section (docs/web.md, 「System and organisation」, the supply page): the one
       table of the node chosen, the reader's own, the platform's or a unit's. -->
  <SupplyCredentials ref="table" :node="node" />
</template>

<script setup lang="ts">
import { ORGANIZATION_KEY, PERSON_NODE, UNIT_KEY } from "~/domain/organization";

import { PLATFORM_NODE } from "#shared/paths";

import type { Organization } from "~/domain/organization";
import type { TabCreate } from "~/domain/tab-create";

interface Props {
  // The organisation chosen, absent at the platform's and the reader's own links; the table reads the unit the tree
  // chooses under it, the company itself where none is.
  company?: Organization;
}

const props = withDefaults(defineProps<Props>(), { company: undefined });
const route = useRoute();

const node = computed<"me" | "platform" | number>(() => {
  if (route.query[ORGANIZATION_KEY] === PLATFORM_NODE) return "platform";
  if (route.query[ORGANIZATION_KEY] === PERSON_NODE || props.company === undefined) return "me";

  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : props.company.id;
});

const table = useTemplateRef<TabCreate>("table");

defineExpose({
  addLabel: computed(() => table.value?.addLabel ?? null),
  addDisabled: computed(() => table.value?.addDisabled ?? false),
  openAdd: () => table.value?.openAdd?.()
});
</script>
