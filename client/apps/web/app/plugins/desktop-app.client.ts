import { isDesktopNewWindowKey, openDesktopWindow, probeDesktopApp, useDesktopApp } from "~/domain/desktop-app";

import type { WindowControls } from "~/domain/desktop-app";

// Whether the console runs in the desktop app's window, asked of the app's bridge once as the page is first drawn
// (docs/web.md, 「The desktop app's window」). The page's root carries who draws the window's controls, so the room
// kept for the system's own is kept by the stylesheet alone; in a browser nothing answers and nothing is marked.
// Where the app says it opens another window, the page holds its shortcut too, beside the title bar's button.
export default defineNuxtPlugin(() => {
  const app = useDesktopApp();

  void probeDesktopApp().then((found) => {
    app.value = found;
    if (found === null) return;

    document.documentElement.dataset.windowControls = found.windowControls;
    if (found.newWindow) keepNewWindowKey(found.windowControls);
  });
});

// The app's own shortcut to another window, held once for the page beside the title bar's button: the app answers it,
// so the key belongs to this window alone and is never the system's, which would take it from every other program.
function keepNewWindowKey(windowControls: WindowControls): void {
  function onKeyDown(event: KeyboardEvent): void {
    if (!isDesktopNewWindowKey(event, windowControls)) return;

    event.preventDefault();
    void openDesktopWindow();
  }

  window.addEventListener("keydown", onKeyDown);
}
