<template>
  <!-- A page asked embedded (docs/web.md, 「A room embedded」): the page alone, with none of the shell around it. A
       bundle's screen stands in its page area here too, which its variant rules are held to. -->
  <UDashboardGroup :style="SCREEN_FRAME" v-bind="{ ...SIDEBAR_GROUP, ...area }" @click.capture="leave">
    <slot />
  </UDashboardGroup>
</template>

<script setup lang="ts">
import { useRouter } from "vue-router";

import { SCREEN_FRAME } from "bmo-ui/app/domain/screen";
import { useBundleArea } from "../domain/console-screens";
import { itemLinkAt, itemLinkId } from "../domain/item-tips";
import { EMBED_GO_MESSAGE, EMBED_READY_MESSAGE, TODO_MESSAGE, asksEmbedded } from "../domain/room-embed";
import { SIDEBAR_GROUP } from "../domain/sidebar-width";
import { provideConsoleFramed, provideConsoleTitleBar } from "../domain/title-bar";

const router = useRouter();
const area = useBundleArea();

// A bundle's screen asking for the console's title bar draws none of its own, and none stands here.
provideConsoleTitleBar();
provideConsoleFramed();

// The window framing the page moves it to another embedded address in place, loading no new document.
function go(event: MessageEvent): void {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;

  const data = event.data as { kind?: unknown; path?: unknown } | null;
  const path = data?.path;

  if (data?.kind !== EMBED_GO_MESSAGE || typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return;

  if (asksEmbedded(router.resolve(path).query.embed)) void router.replace(path);
}

// The frame's `load` comes before the app stands, so the framing window waits for this word to move the page.
onMounted(() => {
  window.addEventListener("message", go);
  if (window.parent !== window) window.parent.postMessage({ kind: EMBED_READY_MESSAGE }, window.location.origin);
});
onBeforeUnmount(() => window.removeEventListener("message", go));

// A press on an item link hands the item to the console framing the page; any other link is the console's one
// handler's to open (`~/domain/console-links`).
function leave(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  if (window.top === window) return;

  const itemLink = itemLinkAt(event.target);
  const item = itemLink === null ? null : itemLinkId(itemLink);

  if (item === null) return;

  event.preventDefault();
  event.stopPropagation();
  window.parent.postMessage({ kind: TODO_MESSAGE, item }, window.location.origin);
}
</script>
