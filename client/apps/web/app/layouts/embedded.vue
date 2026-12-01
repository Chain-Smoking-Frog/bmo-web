<template>
  <!-- A room's page as a bundle's screen frames it (docs/web.md, 「A room embedded」): the page alone, with none of
       the shell around it, and a link to any other console page opened in the window the frame stands in. -->
  <UDashboardGroup :style="SCREEN_FRAME" v-bind="SIDEBAR_GROUP" @click.capture="leave">
    <slot />
  </UDashboardGroup>
</template>

<script setup lang="ts">
import { useRoute } from "vue-router";

import { SCREEN_FRAME } from "bmo-ui/app/domain/screen";
import { SIDEBAR_GROUP } from "../domain/sidebar-width";

const route = useRoute();

// A press on a link to another console page opens it in the window the frame stands in; one within this room, or
// to another site, goes as the link says.
function leave(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;

  const link = (event.target as Element | null)?.closest("a[href]");

  if (!(link instanceof HTMLAnchorElement) || link.target !== "" || window.top === window) return;

  const url = new URL(link.href);

  if (url.origin !== window.location.origin || url.pathname === route.path) return;

  event.preventDefault();
  event.stopPropagation();
  window.top?.location.assign(url.href);
}
</script>
