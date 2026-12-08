import { dropLentPictures } from "../utils/bmo-profile";

// Every own BMO that wears no picture of its own has any company picture once applied to it taken off the receiver,
// each time this server starts (docs/web.md, 「Profile photos」): a BMO wears its own picture or its letter. The agency,
// the receiver and the account service may still be starting when this server does, so the pass waits a moment first,
// and a pass that could not read the supervisors at all is tried again on a growing wait until one does.

const FIRST_DELAY_MS = 5_000;
const RETRY_CAP_MS = 300_000;

export default defineNitroPlugin(() => {
  let wait = FIRST_DELAY_MS;

  const pass = (): void => {
    dropLentPictures().then(
      (tally) => console.log(`lent pictures: ${tally.dropped} dropped, ${tally.failed} failed`),
      (error: unknown) => {
        console.warn(`lent pictures: the supervisors could not be read, trying again in ${wait / 1000} s: ${String(error)}`);
        setTimeout(pass, wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    );
  };

  setTimeout(pass, FIRST_DELAY_MS);
});
