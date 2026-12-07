<template>
  <!-- The supply section with the platform chosen (docs/web.md, 「System and organisation」, the supply tab): the plans the
       platform sells and, last, its ledger and audit — the administrator's. Each part reads on its own. Its default
       policy stands on the policies page, its keys and accounts on the credentials page. -->
  <div class="flex flex-col gap-4" data-org-platform-supply>
    <OrganizationPlatformPlans />
    <OrganizationPlatformRecords />
  </div>
</template>
