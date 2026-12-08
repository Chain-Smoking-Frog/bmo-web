import { finishOwedLeaves } from "../utils/room-leave-taking";

// The leaves the receiver still owes (docs/web.md, 「Access」), asked again on a pass every minute, one pass at a time,
// for as long as this server runs; a pass that cannot read them is said and the next one tries again.

const PASS_MS = 60_000;

export default defineNitroPlugin((nitro) => {
  let passing = false;

  const pass = (): void => {
    if (passing) return;

    passing = true;
    finishOwedLeaves()
      .catch((error: unknown) => console.warn(`room leaves: the owed leaves could not be asked again: ${String(error)}`))
      .finally(() => {
        passing = false;
      });
  };
  const timer = setInterval(pass, PASS_MS);

  nitro.hooks.hook("close", () => clearInterval(timer));
});
