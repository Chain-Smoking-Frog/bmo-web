<template>
  <!-- The side panel as the drawer it is below the width it stands beside the page at (docs/web.md, 「The side
       panel」). It stands in the app's own host for floating parts, right after the app, rather than at the page's end:
       a menu or a dialog opened over it is added at the end, and whatever stood last there is styled again whole,
       every row of the panel with it (docs/web.md, the TODO panel's section). -->
  <UDrawer
    v-model:open="open"
    v-bind="keptDrawer"
    portal="#teleports"
    direction="right"
    :title="$t('side.title.panel')"
    :description="$t('screens.label.todo_description')"
    :handle="false"
    :handle-only="true"
    :ui="{ content: 'side-drawer flex-col w-4/5 max-w-sm xl:hidden' }"
  >
    <template #content>
      <SidePanel place="drawer" @close="open = false" />
    </template>
  </UDrawer>
</template>

<script setup lang="ts">
import { useKeptDrawer } from "~/domain/kept-drawer";

const open = defineModel<boolean>("open", { required: true });
const keptDrawer = useKeptDrawer(open);
</script>
