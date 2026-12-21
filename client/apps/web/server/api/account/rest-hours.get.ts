import { readRestHours } from "../../utils/rest-hours";

import type { RestHoursView } from "#shared/rest-hours";

// The reader's automatic rest hours at each provider (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<RestHoursView[]> => await readRestHours(await signedInUser(event)));
