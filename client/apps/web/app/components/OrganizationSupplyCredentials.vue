<template>
  <!-- The credentials page's supply section at a company or a unit (docs/web.md, 「System and organisation」, the credentials
       page): the unit's own supply keys, and every credential its declarations' roads may name, each group read on its
       own and standing only for a reader who holds that part. -->
  <div class="flex flex-col gap-4" data-org-supply-credentials>
    <OrganizationUnitSupplyKeys :company="company" />
    <SupplyCredentials :unit="unit" />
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
