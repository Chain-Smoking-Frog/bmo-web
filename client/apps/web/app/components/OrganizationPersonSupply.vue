<template>
  <!-- The supply tab with the reader's own node chosen (docs/web.md, 「System and organisation」, the supply tab, and 「Settings」):
       what their own runs go out on — their logins and keys, the order the sources stand in for them, every source a
       layer above decides said with who decided it, and what their supply spent this month; then every credential
       their rows' roads may name, read whole. -->
  <div class="flex flex-col gap-6" data-org-person-supply>
    <SettingsSupply />
    <SupplyCredentials />
  </div>
</template>
