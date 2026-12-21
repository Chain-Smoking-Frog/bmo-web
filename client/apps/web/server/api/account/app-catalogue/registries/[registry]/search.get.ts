import type { CatalogueRegistryHits } from "#shared/app-catalogue";
import { registryParam, searchRegistry } from "../../../../../utils/app-catalogue";

// A registry's skills for the reader's search, or its most downloaded ones (docs/web.md, 「App catalogue」).
export default defineEventHandler(async (event): Promise<CatalogueRegistryHits> => {
  const registry = registryParam(getRouterParam(event, "registry"));
  const query = getQuery(event);
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const cursor = typeof query.cursor === "string" && query.cursor !== "" ? query.cursor : null;

  return await searchRegistry(await signedInUser(event), registry, q, cursor, query.company);
});
