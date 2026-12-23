import type { CredentialsView } from "#shared/credentials";

// The credentials a road may name, for the reader's own rows, with `account` for a person's rows as the administrator
// reads them, or, with `unit`, for a unit's declarations (docs/web.md,
// 「Agent management screen」, an agent's roads, and 「System and organisation」, the supply tab).
export default defineEventHandler(async (event): Promise<CredentialsView> => {
  await signedInUser(event);

  const query = getQuery(event);

  return await nameCredentials(event, await readCredentials(event, credentialsIdOf(query.unit), credentialsIdOf(query.account)));
});
