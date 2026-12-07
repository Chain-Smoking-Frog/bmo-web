// The sidebar's drawer resolved once the page stands (docs/web.md, 「The side panel」): the dashboard sidebar draws its
// phone drawer through Nuxt UI's lazy overlay, an async component, and the library's own idle preload loads the module
// without resolving that component. Left so, the first press draws a placeholder and the drawer mounts a task later,
// once the import settles; resolved here, the first press mounts it at once as every later one does. Where the chunk
// is not on the page yet, this starts it loading as soon as the page stands rather than at the next idle moment.
import { lazyOverlays } from "@nuxt/ui/runtime/utils/lazy-overlay.js";

// The loader Vue's async component keeps on its definition; calling it resolves the component for every later use.
type AsyncWrapper = { __asyncLoader?: () => Promise<unknown> };

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook("app:mounted", () => {
    (lazyOverlays.drawer as AsyncWrapper).__asyncLoader?.().catch(() => {
      // A failed load is tried again by the drawer itself at the press.
    });
  });
});
