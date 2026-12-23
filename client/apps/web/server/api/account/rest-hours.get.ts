import { readOwnRest } from "../../utils/rest-hours";

import type { OwnRestView } from "#shared/rest-hours";

// The reader's automatic rest hours (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<OwnRestView> => await readOwnRest(await signedInUser(event)));
