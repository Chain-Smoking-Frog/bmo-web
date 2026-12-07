<template>
  <!-- The policies page's supply section with the platform chosen (docs/web.md, 「System and organisation」, the policies page):
       the platform's default supply policy — conversion, reservation size and enforcement — and the personal-account
       rule, the administrator's. Each part reads on its own. -->
  <div class="flex flex-col gap-4" data-org-platform-supply-policy>
    <OrganizationPlatformCredits />
    <SupplyAccountsRule path="/api/organization/platform/accounts" top />
  </div>
</template>
