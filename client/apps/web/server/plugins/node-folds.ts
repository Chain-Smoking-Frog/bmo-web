import { foldNodes } from "../utils/node-folds";

// What the console kept of a person's nodes folded into agency's records once each time this server starts
// (docs/accounts.md, 「Invitations and a person's machine」). The account service, agency and the node service may
// still be starting when this server does, so the pass waits a moment first, and a pass that could not read one of
// them is tried again on a growing wait until one does.

const FIRST_DELAY_MS = 10_000;
const RETRY_CAP_MS = 300_000;

export default defineNitroPlugin(() => {
  let wait = FIRST_DELAY_MS;

  const pass = (): void => {
    foldNodes().then(
      (done) => console.log(`node folds: ${done.refiled} refiled, ${done.folded} folded`),
      (error: unknown) => {
        console.warn(`node folds: a unit could not be read, trying again in ${wait / 1000} s: ${String(error)}`);
        setTimeout(pass, wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    );
  };

  setTimeout(pass, FIRST_DELAY_MS);
});
