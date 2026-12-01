import type { CatalogueApp } from "#shared/app-catalogue";
import { switchBuiltin } from "../../../../utils/app-catalogue";

// A built-in extension switched off or on for the signed-in reader, or for a unit they head (docs/web.md,
// 「App catalogue」, its built-in extensions): its app's own setting on the delegation chain.
export default defineEventHandler(async (event): Promise<CatalogueApp> => {
  const name = getRouterParam(event, "name")?.trim() ?? "";

  if (!/^[a-z][a-z0-9-]{0,63}$/.test(name)) {
    throw createError({ statusCode: 400, statusMessage: "an extension name is required" });
  }

  const body = (await readBody<{ on?: unknown; unit?: unknown }>(event).catch(() => null)) ?? {};
  const unit = typeof body.unit === "number" && Number.isInteger(body.unit) && body.unit > 0 ? body.unit : null;

  return await switchBuiltin(await signedInUser(event), name, body.on === true, unit, getQuery(event).company);
});
