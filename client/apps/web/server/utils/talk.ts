import { companyMembers } from "./account-service";

/** Whether the reader may talk with a person alone: another member of the reader's own company who has not left, the
 * people a room of theirs may let in. Thrown where the account service cannot say. */
export async function mayTalkWith(reader: number | null, user: string, key: string): Promise<boolean> {
  if (user === String(reader)) return false;

  return (await companyMembers(null, { key })).some((member) => member.user === user);
}
