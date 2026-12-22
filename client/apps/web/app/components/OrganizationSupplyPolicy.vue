<template>
  <!-- The use policies page's supply section at a company or a unit (docs/web.md, 「System and organisation」, the use policies
       page): who under the unit may use which supply — its organisation supply and the providers and models open to
       them — each group read on its own and standing only for a reader who holds that part. The personal-account rule
       and the monthly credit allowance stand beside it, read from the chain on their own: a credit manager who heads
       none of the unit's sources reads them all the same. -->
  <div class="flex flex-col gap-4" data-org-supply-policy>
    <OrganizationAgentSupply :company="company" :part="part" />
    <template v-if="part === 'rules'">
      <SupplyAccountsRule :path="`/api/organization/units/${unit}/supply/accounts`" />
      <SupplyCreditAllowance :path="`/api/organization/units/${unit}/supply/allowance`" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useChosenUnit } from "~/domain/organization";

import type { Organization } from "~/domain/organization";

interface Props {
  // The organisation chosen; each group reads the unit the tree chooses under it, the company itself where none is.
  company: Organization;
  // Which of the use policies' tabs is open: the providers and models, or the supply rules.
  part: "providers" | "rules";
}

const props = defineProps<Props>();

const unit = useChosenUnit(() => props.company.id);
</script>
