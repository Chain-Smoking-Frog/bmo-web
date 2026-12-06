<template>
  <!-- The title bar's one set of buttons, the same on every screen and in the same places: the deployment's mark
       first, then the usage figures — the accounts' and their own usage sources for the administrator, a member's own
       usage sources alone for a member — and the TODO button last for every login, since every
       login has a TODO panel. The set stands at the bar's right
       end, so words that grow move only what stands before them: the mark's ticking time moves nothing (docs/web.md,
       「The title bar」). The layout
       holds this one instance, so a page change neither stands it up again nor reads its figures again. In the
       desktop app's window the window's controls close the set, where the app says the console draws them
       (「The desktop app's window」). -->
  <span class="flex shrink-0 items-center gap-1" data-title-bar-actions>
    <DeployMark />
    <UsageMeters v-if="administrator" />
    <UsageSourcesMeters v-else />
    <TodoOpenButton />
    <DesktopWindowControls />
  </span>
</template>

<script setup lang="ts">
import { useAdministrator } from "~/domain/access";

const administrator = useAdministrator();
</script>
