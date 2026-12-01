import { listSecrets, messengersOf } from "../../utils/account-service";
import { callerOf } from "../../utils/organization";

import type { MessengersView } from "../../utils/account-service";

// The signed-in person's messenger accounts, each chat service with whether their organisation lets them use it, and
// the nodes an account read through a node may connect from (docs/web.md, 「Settings」, the messengers section).
export default defineEventHandler(async (event): Promise<MessengersView & { items: (MessengersView["items"][number] & { signIn?: { secret: string; fields: string[]; kept?: boolean } | null })[] }> => {
  const signed = await signedInUser(event);

  if (signed.id === null) return { items: [], nodes: [] };

  const read = await messengersOf(signed.id, callerOf(signed));

  // Whether the person keeps what a service that signs their account in itself asks of them, read off the names in
  // their own folder of the secret store alone, an administrator's too (docs/web.md, 「Settings」, the messengers
  // section).
  if (!read.items.some((item) => item.signIn !== undefined && item.signIn !== null)) return read;

  const kept = new Set((await listSecrets(String(signed.id), {}, true).catch(() => [])).map((secret) => secret.name));

  return { ...read, items: read.items.map((item) => (item.signIn ? { ...item, signIn: { ...item.signIn, kept: kept.has(item.signIn.secret) } } : item)) };
});
