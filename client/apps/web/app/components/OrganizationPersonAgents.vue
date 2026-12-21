<template>
  <!-- The reader's own agents at their own node (docs/web.md, 「System and organisation」, the agents page, and 「Settings」): their agents
       in one table, every row standing on the settings their organisation handed down at sign-up and changed, added or
       removed as far as its permissions allow — their supervisors, each with its name, call names, persona and picture in
       its own settings, and the agents of the roles over the set the organisation supplies, each with the reader's own
       instruction to it. The table may stand empty. Under them, the automatic rest hours their agents follow. Their own repositories stand on the repositories page. -->
  <div class="flex flex-col gap-6" data-org-person-agents>
    <SettingsOwnAgents />
    <OwnRestHours />
  </div>
</template>
