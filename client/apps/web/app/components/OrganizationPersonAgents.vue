<template>
  <!-- The agents tab with the reader's own node chosen (docs/web.md, 「System and organisation」, the agents tab, and 「Settings」):
       their agents in one table, every row standing on the settings their organisation handed down at sign-up and
       changed, added or removed as far as its permissions allow — their supervisors, each with its name, call names,
       persona and picture in its own settings, and the agents of the roles over the set the organisation supplies, each
       with the reader's own instruction to it. The table may stand empty. -->
  <div class="flex flex-col gap-6" data-org-person-agents>
    <SettingsOwnAgents />
    <SettingsOwnRepositories />
  </div>
</template>
