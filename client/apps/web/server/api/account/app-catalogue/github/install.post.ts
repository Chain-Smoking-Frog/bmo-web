import type { CatalogueApp } from "#shared/app-catalogue";
import { installGithub } from "../../../../utils/app-catalogue";

// An item of a GitHub repository installed for the signed-in reader, pinned to the commit the store read it at
// (docs/web.md, 「App catalogue」, its repository install).
export default defineEventHandler(async (event): Promise<CatalogueApp> => {
  const body = (await readBody<{ url?: unknown; language?: unknown }>(event).catch(() => null)) ?? {};
  const url = typeof body.url === "string" ? body.url.trim() : "";

  if (url === "") throw createError({ statusCode: 400, statusMessage: "an address is required" });

  const language = typeof body.language === "string" && body.language !== "" ? body.language : null;

  return await installGithub(await signedInUser(event), url, language, getQuery(event).company);
});
