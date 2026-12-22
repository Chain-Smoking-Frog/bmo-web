// The console's own stylesheet whole as it ships, for a check that draws it on a page of its own rather than
// the whole console. The browser reads it as it reads any stylesheet, passing over the build's own imports and
// at-rules it has no use for.

export const CONSOLE_CSS = await Bun.file(new URL("../../apps/web/app/assets/css/main.css", import.meta.url)).text();
