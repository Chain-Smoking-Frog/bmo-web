import { toReceiver } from "../../utils/federation";

// This server's signed key document, at the address a server is known by.
export default defineEventHandler(async (event) => await toReceiver(event, "/federation/v1/server"));
