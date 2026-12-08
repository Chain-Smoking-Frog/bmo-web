import { setPicture } from "../../../utils/pictures";

// A picture set in the console for a room, by whoever governs it, or for an agent, by the administrator (docs/web.md,
// 「Profile photos」); a person's own is set at the account's own route.
export default defineEventHandler(async (event) => await setPicture(event));
