import { signedInOf } from "../utils/accounts";

import type { Sealed } from "../utils/accounts";

// The browser's own read of its session (docs/web.md, 「Access」) carries whether the one signed in is a platform
// administrator as the account service's relation check answers it now, never a word kept in the seal: a sumida
// login whose check cannot be asked reads as no administrator. A console login, which holds no sumida session, is
// left as its seal stands.
export default defineNitroPlugin(() => {
  sessionHooks.hook("fetch", async (session) => {
    if (session.sid === undefined || session.user === undefined) return;

    session.administrator = (await signedInOf(session as Sealed)).administrator;
  });
});
