import { watchDesktopMachines } from "../utils/desktop-machines";

// The paired PCs still waiting watched once each time this server starts, so a PC that attached while the console was
// down is set as its account's node and named after the PC (docs/accounts.md, 「Desktop pairing」). The units may
// still be starting when this server does, so the watch waits a moment first; a pass that cannot be made is tried
// again inside the watch.

const FIRST_DELAY_MS = 10_000;

export default defineNitroPlugin(() => {
  setTimeout(watchDesktopMachines, FIRST_DELAY_MS);
});
