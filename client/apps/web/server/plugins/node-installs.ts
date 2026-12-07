import { watchInstalls } from "../utils/node-installs";

// The node installs still waiting watched once each time this server starts, so a machine that attached while the
// console was down is set as its account's node (docs/accounts.md, 「A node added by an install code」). The units
// may still be starting when this server does, so the watch waits a moment first; a pass that cannot be made is
// tried again inside the watch.

const FIRST_DELAY_MS = 10_000;

export default defineNitroPlugin(() => {
  setTimeout(watchInstalls, FIRST_DELAY_MS);
});
