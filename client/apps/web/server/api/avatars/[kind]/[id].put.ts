import { setPicture } from "../../../utils/pictures";

// A picture set in the console for a room, by whoever governs it, or for a person or an agent, by the administrator
// (docs/web.md, 「Profile photos」).
export default defineEventHandler(async (event) => await setPicture(event));
