import type { CatalogueApp } from "#shared/app-catalogue";
import { installRegistry, registryParam } from "../../../../../utils/app-catalogue";

// A registry's skill installed for the signed-in reader at the version and source hash they were shown
// (docs/web.md, 「App catalogue」).
export default defineEventHandler(async (event): Promise<CatalogueApp> => {
  const registry = registryParam(getRouterParam(event, "registry"));
  const body = (await readBody<Record<string, unknown>>(event).catch(() => null)) ?? {};
  const word = (name: string): string => {
    const value = body[name];

    if (typeof value !== "string" || value === "") throw createError({ statusCode: 400, statusMessage: `${name} is required` });

    return value;
  };
  const pick = {
    publisher: word("publisher"),
    slug: word("slug"),
    version: word("version"),
    sourceHash: word("sourceHash"),
    ...(typeof body.language === "string" && body.language !== "" ? { language: body.language } : {})
  };

  return await installRegistry(await signedInUser(event), registry, pick, getQuery(event).company);
});
