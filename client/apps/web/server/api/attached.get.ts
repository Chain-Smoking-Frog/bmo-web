import { attachedSlots } from "../utils/slots";

import type { Attached } from "#shared/attached";

// What fills the console's slots, as every signed-in login's screens read it (docs/web.md, 「What fills a slot」).
export default defineEventHandler(async (event): Promise<Attached> => {
  await requireUserSession(event);

  return attachedSlots();
});
