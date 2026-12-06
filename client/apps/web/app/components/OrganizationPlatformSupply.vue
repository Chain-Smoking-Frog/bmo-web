<template>
  <!-- The supply tab with the platform chosen (docs/web.md, 「System and organisation」, the supply tab): the platform's own
       supply — its default policy, the personal-account rule, conversion, reservation size and enforcement, the plans it sells, its own keys and
       Claude accounts, and last its ledger and audit — the administrator's. Each part reads on its own. -->
  <div class="flex flex-col gap-4" data-org-platform-supply>
    <OrganizationPlatformCredits />
    <SupplyAccountsRule path="/api/organization/platform/accounts" top />
    <OrganizationPlatformPlans />
    <OrganizationPlatformAccounts />
    <OrganizationPlatformRecords />
  </div>
</template>
