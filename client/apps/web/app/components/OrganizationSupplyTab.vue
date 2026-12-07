<template>
  <!-- The organisation screen's supply tab at a company or a unit (docs/web.md, 「System and organisation」, the supply tab): its
       policy and credits, its own supply, the credentials its declarations' roads may name and the plan it runs on,
       each group read on its own and standing only for a reader who holds that part. -->
  <div class="flex flex-col gap-4" data-org-supply>
    <OrganizationSupply :company="company" />
    <OrganizationAgentSupply :company="company" />
    <SupplyCredentials :unit="unit" />
    <OrganizationPlans :company="company" />
  </div>
</template>

<script setup lang="ts">
import { UNIT_KEY } from "~/domain/organization";

import type { Organization } from "~/domain/organization";

interface Props {
  // The organisation chosen; each group reads the unit the tree chooses under it, the company itself where none is.
  company: Organization;
}

const props = defineProps<Props>();
const route = useRoute();

// The unit the tree chooses under the organisation, the company itself where none is.
const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : props.company.id;
});
</script>
