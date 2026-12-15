<template>
  <!-- A page asked embedded (docs/web.md, 「A room embedded」): the page alone, with none of the shell around it, and
       a link to any other console page opened in the window the frame stands in. A bundle's screen stands in its page
       area here too, which its variant rules are held to. -->
  <UDashboardGroup :style="SCREEN_FRAME" v-bind="{ ...SIDEBAR_GROUP, ...area }" @click.capture="leave">
    <slot />
  </UDashboardGroup>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";

import { SCREEN_FRAME } from "bmo-ui/app/domain/screen";
import { useBundleArea } from "../domain/console-screens";
import { itemLinkAt, itemLinkId } from "../domain/item-tips";
import { EMBED_GO_MESSAGE, EMBED_READY_MESSAGE, TODO_MESSAGE, asksEmbedded } from "../domain/room-embed";
import { SIDEBAR_GROUP } from "../domain/sidebar-width";
import { SHARE_MESSAGE, sharePage } from "../domain/side-panel";
import { provideConsoleFramed, provideConsoleTitleBar } from "../domain/title-bar";

const route = useRoute();
const router = useRouter();
const base = useRuntimeConfig().app.baseURL;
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

// A press on an item link hands the item to the console framing the page. A press on a link to another console page
// opens it in the window the frame stands in, a share page in the side panel of the console framing the room; one
// within this room, or to another site, goes as the link says.
function leave(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;

  if (window.top === window) return;

  const itemLink = itemLinkAt(event.target);
  const item = itemLink === null ? null : itemLinkId(itemLink);

  if (item !== null && !event.altKey) {
    event.preventDefault();
    event.stopPropagation();
    window.parent.postMessage({ kind: TODO_MESSAGE, item }, window.location.origin);
    return;
  }

  const link = (event.target as Element | null)?.closest("a[href]");

  if (!(link instanceof HTMLAnchorElement) || link.target !== "") return;

  const url = new URL(link.href);

  if (url.origin !== window.location.origin || url.pathname === route.path) return;

  event.preventDefault();
  event.stopPropagation();

  // A share page is handed to the console framing the room, which opens it in its side panel.
  if (sharePage(url.href, window.location.origin, base)) {
    window.parent.postMessage({ kind: SHARE_MESSAGE, href: url.href, title: link.textContent?.trim() || url.href }, window.location.origin);
    return;
  }

  window.top?.location.assign(url.href);
}
</script>
