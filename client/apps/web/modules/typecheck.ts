import { join } from "node:path";

import { defineNuxtModule } from "nuxt/kit";

// The type check of the projects Nuxt generates (docs/web.md, the static check): each is checked incrementally, its
// build info kept outside the build folder, which preparing the app empties, and the type references are written in
// one order, which Nuxt otherwise leaves to whichever module's manifest it read first.

interface TypeReference {
  types?: string;
  path?: string;
}

interface Project {
  compilerOptions?: object;
}

/** Puts type references in one order, whatever order they were gathered in. */
export function sortReferences(references: TypeReference[]): void {
  const named = (reference: TypeReference): string => reference.types ?? reference.path ?? "";
  references.sort((a, b) => (named(a) < named(b) ? -1 : named(a) > named(b) ? 1 : 0));
}

/** Has a generated project checked incrementally, its build info under the app's folder by the project's name. */
export function checkIncrementally(project: Project, appDir: string, name: string): void {
  project.compilerOptions = {
    ...project.compilerOptions,
    incremental: true,
    tsBuildInfoFile: join(appDir, ".typecheck", `${name}.tsbuildinfo`)
  };
}

export default defineNuxtModule({
  meta: { name: "bmo-typecheck" },
  setup(_options, nuxt) {
    const appDir = nuxt.options.rootDir;
    nuxt.hook("prepare:types", (types) => {
      sortReferences(types.references);
      sortReferences(types.nodeReferences);
      sortReferences(types.sharedReferences);
      checkIncrementally(types.tsConfig, appDir, "app");
      checkIncrementally(types.nodeTsConfig, appDir, "node");
      checkIncrementally(types.sharedTsConfig, appDir, "shared");
    });
    // The server's project is Nitro's to write, from its own settings.
    nuxt.hook("nitro:config", (nitro) => {
      nitro.typescript ??= {};
      nitro.typescript.tsConfig ??= {};
      checkIncrementally(nitro.typescript.tsConfig, appDir, "server");
    });
  }
});
