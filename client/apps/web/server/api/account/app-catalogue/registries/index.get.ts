import type { CatalogueRegistry } from "#shared/app-catalogue";
import { listRegistries } from "../../../../utils/app-catalogue";

// The outside skill registries the signed-in reader's store is attached to (docs/web.md, 「App catalogue」).
export default defineEventHandler(async (event): Promise<CatalogueRegistry[]> => {
  return await listRegistries(await signedInUser(event), getQuery(event).company);
});
