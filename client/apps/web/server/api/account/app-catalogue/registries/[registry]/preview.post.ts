import type { CatalogueRegistryPreview } from "#shared/app-catalogue";
import { previewRegistry, registryParam } from "../../../../../utils/app-catalogue";

// A registry's skill read and shown with nothing kept, for the reader to confirm (docs/web.md, 「App catalogue」).
export default defineEventHandler(async (event): Promise<CatalogueRegistryPreview> => {
  const registry = registryParam(getRouterParam(event, "registry"));
  const body = (await readBody<{ publisher?: unknown; slug?: unknown }>(event).catch(() => null)) ?? {};
  const { publisher, slug } = body;

  if (typeof publisher !== "string" || publisher === "" || typeof slug !== "string" || slug === "") {
    throw createError({ statusCode: 400, statusMessage: "a publisher and a slug are required" });
  }

  return await previewRegistry(await signedInUser(event), registry, { publisher, slug }, getQuery(event).company);
});
