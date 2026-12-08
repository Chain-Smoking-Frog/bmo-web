<template>
  <!-- The organisation screen's supply section at a company or a unit (docs/web.md, 「System and organisation」, the supply
       tab): its credits and this month's spend, for a reader who holds its credits. Who may use its supply stands on the
       policies page and its keys on the credentials page. -->
  <div class="flex flex-col gap-4" data-org-supply>
    <OrganizationSupply :company="company" />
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
