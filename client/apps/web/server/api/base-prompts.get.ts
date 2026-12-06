import type { BasePromptsView } from "#shared/base-prompts";

// Every base prompt with whether its text follows the release; the administrator's alone, as the agency lets the owner
// alone change them (the agency's `docs/base-prompts.md`; docs/web.md, 「Access」).
export default defineEventHandler(async (event): Promise<BasePromptsView> => {
  await signedInUser(event);

  return await readBasePrompts(event);
});
