import { carryBmoPictures } from "../utils/bmo-profile";

// Each account's own BMO's picture set on its agent page moved into the person's BMO profile, and a company's once lent
// picture taken off, each time this server starts (docs/web.md, 「Profile photos」). The agency, the receiver and the
// account service may still be starting when this server does, so the pass waits a moment first, and a pass that
// could not read what it needs at all is tried again on a growing wait until one does.

const FIRST_DELAY_MS = 5_000;
const RETRY_CAP_MS = 300_000;

export default defineNitroPlugin(() => {
  let wait = FIRST_DELAY_MS;

  const pass = (): void => {
    carryBmoPictures().then(
      (tally) => console.log(`bmo pictures: ${tally.carried} carried, ${tally.dropped} dropped, ${tally.withheld} withheld, ${tally.failed} failed`),
      (error: unknown) => {
        console.warn(`bmo pictures: what the pass reads could not be read, trying again in ${wait / 1000} s: ${String(error)}`);
        setTimeout(pass, wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    );
  };

  setTimeout(pass, FIRST_DELAY_MS);
});
