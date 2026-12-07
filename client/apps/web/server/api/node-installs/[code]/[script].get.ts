import { AccountRefusal, nodeInstallScript } from "../../../utils/account-service";
import { watchInstalls } from "../../../utils/node-installs";

import { wording } from "#shared/wording";

// The script an install line fetches by its code, with no sign-in (docs/web.md, 「Access」; docs/accounts.md, 「A
// node added by an install code」): the machine's jake install, handed its hub, credential and name. It is kept by
// no cache on the way and written to no log, and a fetch starts the watch that sets the machine as its account's
// node once it attaches. A refusal answers its status with a sentence the install line shows.
export default defineEventHandler(async (event): Promise<string> => {
  const code = String(getRouterParam(event, "code") ?? "");
  const script = String(getRouterParam(event, "script") ?? "");

  setResponseHeader(event, "cache-control", "no-store");
  setResponseHeader(event, "content-type", "text/plain; charset=utf-8");

  try {
    const text = await nodeInstallScript(code, script);

    watchInstalls();

    return text;
  } catch (error) {
    const refusal = error instanceof AccountRefusal ? error : null;
    const keys: Record<string, string> = {
      "install-closed": "machines.error.install_closed",
      "not-found": "machines.error.install_none",
      "no-hub": "machines.error.install_no_hub"
    };
    const key = keys[refusal?.code ?? ""] ?? "machines.error.install_failed";

    setResponseStatus(event, refusal === null ? 503 : refusal.status);

    return `${wording(key)}\n`;
  }
});
