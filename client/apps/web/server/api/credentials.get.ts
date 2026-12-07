import type { CredentialsView } from "#shared/credentials";

// The credentials a road may name, for the reader's own rows or, with `unit`, for a unit's declarations (docs/web.md,
// 「Agent management screen」, an agent's roads, and 「System and organisation」, the supply tab).
export default defineEventHandler(async (event): Promise<CredentialsView> => {
  await signedInUser(event);

  return await readCredentials(event, credentialsUnitOf(getQuery(event).unit));
});
