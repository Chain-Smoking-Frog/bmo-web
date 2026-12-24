import { parse } from "acorn";
import { init, parse as lex } from "es-module-lexer";

import { bare } from "./bare-specifier";

import type { ImportSpecifier } from "es-module-lexer";

// What a console bundle takes from the libraries the console shares, read off the bundle's own files, and how that
// reads against what a console offers (docs/web.md, 「Screens a unit brings」).

/** What a bundle imports by library path, each with the names it binds; a namespace or dynamic import asks the path
 * alone. */
export type BundleUses = ReadonlyMap<string, ReadonlySet<string>>;

/** What a console offers a bundle: each path it shares, with the names that path exports. */
export type ConsoleOffers = Readonly<Record<string, readonly string[]>>;

// The names a static import or a re-export takes of its library, read off its statement alone.
function namesOf(statement: string): string[] {
  const [node] = parse(statement, { ecmaVersion: "latest", sourceType: "module" }).body;
  const written = (name: { type: string; name?: string; value?: unknown }) => (name.type === "Identifier" ? name.name! : String(name.value));

  if (node?.type === "ImportDeclaration") {
    return node.specifiers.flatMap((taken) => {
      if (taken.type === "ImportNamespaceSpecifier") return [];

      return [taken.type === "ImportDefaultSpecifier" ? "default" : written(taken.imported)];
    });
  }

  return node?.type === "ExportNamedDeclaration" ? node.specifiers.map((taken) => written(taken.local)) : [];
}

/**
 * Everything a bundle whose module stands at `entry` imports of the shared libraries, its own files read through
 * `read` as far as static and dynamic imports reach; a dynamic import of an address not written as a string is
 * passed over. A file outside the module's origin is never read.
 */
export async function bundleUses(entry: string, read: (address: string) => Promise<string>): Promise<BundleUses> {
  await init;

  const uses = new Map<string, Set<string>>();
  const files = [new URL(entry).href];
  const origin = new URL(entry).origin;

  const take = (source: string, address: string, one: ImportSpecifier) => {
    const specifier = one.n;

    // `import.meta` and an address made at run time name nothing to read.
    if (one.d === -2 || specifier === undefined) return;

    if (!bare(specifier)) {
      const file = new URL(specifier, address);

      if (file.origin !== origin) throw new Error(`the bundle's file at ${address} imports ${file.href}, which is not the bundle's own`);
      if (!files.includes(file.href)) files.push(file.href);

      return;
    }

    const names = uses.get(specifier) ?? new Set<string>();

    if (one.d === -1) for (const name of namesOf(source.slice(one.ss, one.se))) names.add(name);

    uses.set(specifier, names);
  };

  // The list grows as it is walked, each file once.
  for (const address of files) {
    const source = await read(address);

    for (const one of lex(source)[0]) take(source, address, one);
  }

  return uses;
}

/** What a bundle takes that a console does not offer, one line each. */
export function misfits(uses: BundleUses, offers: ConsoleOffers): string[] {
  return [...uses].flatMap(([path, names]) => {
    if (!Object.hasOwn(offers, path)) return [`the console shares no ${path}`];

    return [...names].filter((name) => !offers[path]!.includes(name)).map((name) => `${path} offers no ${name}`);
  });
}
