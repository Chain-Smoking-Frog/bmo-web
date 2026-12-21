import { wording } from "#shared/wording";

import { accountVoices, dropAccountVoice, voiceAccountOf } from "../../utils/receiver";

import type { VoicePrint } from "#shared/types";

// One of the logged-in account's saved voices deleted, named by the query's `key`; answers the ones left.
export default defineEventHandler(async (event): Promise<VoicePrint[]> => {
  const account = voiceAccountOf(await signedInUser(event));
  const { key } = getQuery(event);

  // A dot segment would resolve the receiver's path to another route.
  if (typeof key !== "string" || key === "" || key === "." || key === "..") throw fail(400, wording("room.error.receiver_bad_request"));

  await dropAccountVoice(account, key);

  return await accountVoices(account);
});
