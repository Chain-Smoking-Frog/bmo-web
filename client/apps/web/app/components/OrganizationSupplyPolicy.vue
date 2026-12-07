<template>
  <!-- The policies page's supply section at a company or a unit (docs/web.md, 「System and organisation」, the policies
       page): who under the unit may use which supply — its supply policy, its organisation supply, its people's own
       accounts and the providers and models open to them — each group read on its own and standing only for a reader
       who holds that part. -->
  <div class="flex flex-col gap-4" data-org-supply-policy>
    <OrganizationSupplyRule :company="company" />
    <OrganizationAgentSupply :company="company" />
  </div>
</template>

<script setup lang="ts">
import type { Organization } from "~/domain/organization";

interface Props {
  // The organisation chosen; each group reads the unit the tree chooses under it, the company itself where none is.
  company: Organization;
}

defineProps<Props>();
</script>
