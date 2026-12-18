<template>
  <!-- The title bar's one set of buttons, the same on every screen and in the same places: the deployment's mark
       first, then the usage figures — the accounts' for the administrator, a member's own logins' for a member, and
       each reader's own usage sources under them — and the TODO button last for every login, since every
       login has a TODO panel. The set stands at the bar's right
       end, so words that grow move only what stands before them: the mark's ticking time moves nothing (docs/web.md,
       「The title bar」). The layout
       holds this one instance, so a page change neither stands it up again nor reads its figures again. In the
       desktop app's window the button that opens another one and the update the app keeps stand before the window's controls, which close the set, where the app says the console draws them
       (「The desktop app's window」). -->
  <span class="flex shrink-0 items-center gap-1" data-title-bar-actions>
    <DeployMark />
    <UsageMeters />
    <TodoOpenButton />
    <DesktopNewWindowButton />
    <DesktopUpdateButton />
    <DesktopWindowControls />
  </span>
</template>
