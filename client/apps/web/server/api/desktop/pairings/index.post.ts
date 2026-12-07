import { askPairing } from "../../../utils/account-service";
import { pairingFailure } from "../../../utils/pairings";

import type { PairingAsk } from "@web/server-client";

// A pairing asked by the desktop app, with no sign-in, for the address the proxy names (docs/web.md, 「Access」): the
// body names the PC the app runs on, its machine fingerprint and computer name, and the answer is the id the app
// keeps, the code the console approves it by as the person signs in on the app, and how long to wait between reads.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ machine?: unknown; computer?: unknown } | null>(event).catch(() => null);
  const pc: PairingAsk = {
    ...(typeof body?.machine === "string" ? { machine: body.machine } : {}),
    ...(typeof body?.computer === "string" ? { computer: body.computer } : {})
  };

  try {
    const made = await askPairing(browserAddress(event), pc);

    setResponseStatus(event, 201);

    return { pairing: made.pairing, code: made.code, pollAfterSeconds: made.pollAfterSeconds };
  } catch (error) {
    throw pairingFailure(error);
  }
});
