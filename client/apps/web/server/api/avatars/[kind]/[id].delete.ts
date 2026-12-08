import { dropPicture } from "../../../utils/pictures";

// The console's picture of a room or an agent dropped: a room's by whoever governs it, so the provider's stands again,
// an agent's by the administrator (docs/web.md, 「Profile photos」).
export default defineEventHandler(async (event) => await dropPicture(event));
