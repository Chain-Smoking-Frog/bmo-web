import { adoptReceiverPictures } from "../utils/adopted-pictures";

// Each console user's picture still set on the receiver moved to the account service each time this server starts
// (docs/web.md, 「Profile photos」); after the first pass none is left to move. The receiver and the account service
// may still be starting when this server does, so the pass waits a moment first, and a pass that could not read them
// at all is tried again on a growing wait until one does.

const FIRST_DELAY_MS = 5_000;
const RETRY_CAP_MS = 300_000;

export default defineNitroPlugin(() => {
  let wait = FIRST_DELAY_MS;

  const pass = (): void => {
    adoptReceiverPictures().then(
      (tally) => console.log(`adopted pictures: ${tally.adopted} moved, ${tally.failed} failed`),
      (error: unknown) => {
        console.warn(`adopted pictures: the pictures could not be read, trying again in ${wait / 1000} s: ${String(error)}`);
        setTimeout(pass, wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    );
  };

  setTimeout(pass, FIRST_DELAY_MS);
});
