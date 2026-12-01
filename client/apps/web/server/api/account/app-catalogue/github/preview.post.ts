import type { CataloguePreview } from "#shared/app-catalogue";
import { previewGithub } from "../../../../utils/app-catalogue";

// What an item of a GitHub repository is, read and shown with nothing kept, for the reader to confirm before it is
// installed (docs/web.md, 「App catalogue」, its repository install).
export default defineEventHandler(async (event): Promise<CataloguePreview> => {
  const body = (await readBody<{ url?: unknown }>(event).catch(() => null)) ?? {};
  const url = typeof body.url === "string" ? body.url.trim() : "";

  if (url === "") throw createError({ statusCode: 400, statusMessage: "an address is required" });

  return await previewGithub(await signedInUser(event), url, getQuery(event).company);
});
