import { defineAsyncComponent, markRaw, provide } from "vue";

import type { Component } from "vue";

/** The key a screen a unit brings borrows the pipeline editor by (docs/web.md, 「Lent editors」). */
export const CONSOLE_PIPELINE_EDITOR = "bmo-console-pipeline-editor";

export interface ConsoleEditorOffer {
  component: Component;
}

// Loaded once a screen mounts one, so no page carries the canvas for the offer.
const lent = (load: () => Promise<Component>): ConsoleEditorOffer => ({ component: markRaw(defineAsyncComponent(load)) });

/** Offers the editor to every screen under the layout. */
export function provideConsoleEditors(): void {
  provide(CONSOLE_PIPELINE_EDITOR, lent(() => import("~/components/PipelineEditor.vue")));
}
