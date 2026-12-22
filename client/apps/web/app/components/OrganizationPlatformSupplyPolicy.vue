<template>
  <!-- The use policies page's supply section with the platform chosen (docs/web.md, 「System and organisation」, the use policies page):
       the platform's credit settings — conversion, reservation size and enforcement — the personal-account rule and the
       monthly credit allowance, the administrator's. Each part reads on its own. -->
  <div class="flex flex-col gap-4" data-org-platform-supply-policy>
    <OrganizationPlatformCredits />
    <SupplyAccountsRule path="/api/organization/platform/accounts" top />
    <SupplyCreditAllowance path="/api/organization/platform/allowance" top />
  </div>
</template>
