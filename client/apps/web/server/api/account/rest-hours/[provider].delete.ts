import { dropRestHours } from "../../../utils/rest-hours";

import type { RestHoursView } from "#shared/rest-hours";

// The reader's list for one provider put back to the provider's own hours.
export default defineEventHandler(async (event): Promise<RestHoursView> => await dropRestHours(await signedInUser(event), axisName(getRouterParam(event, "provider"))));
