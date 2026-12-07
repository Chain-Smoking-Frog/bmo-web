<template>
  <!-- The credentials page's supply section with the platform chosen (docs/web.md, 「System and organisation」, the credentials
       page): the platform's own keys and Claude accounts, and the secrets the agency's provider tools read, the
       administrator's. Each part reads on its own. -->
  <div class="flex flex-col gap-4" data-org-platform-supply-credentials>
    <OrganizationPlatformAccounts />
    <ProviderSecretSettings />
  </div>
</template>
