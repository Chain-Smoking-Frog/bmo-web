import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../../support/globals";

import { useWebSql } from "../../../../apps/web/server/utils/db";
import { standInHandler } from "../../../support/route-handler";
import { scratchWebDatabase } from "../../../support/web-database";

// Whether each account shows its presence (docs/web.md, 「Presence and typing」): shown until turned off, kept per
// account and read back by that account alone.

await scratchWebDatabase();

interface FakeEvent {
  body: unknown;
}

const globals: Record<string, unknown> = globalThis;
let account = 1;

globalsRestoredAfter(["defineEventHandler", "fail", "readBody", "signedInUser", "useWebSql"]);
globals.defineEventHandler = (handler: unknown) => handler;
globals.signedInUser = async () => ({ name: "tester", id: account, administrator: false });
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
globals.readBody = async (event: FakeEvent) => event.body;
globals.useWebSql = useWebSql;

const read = standInHandler((await import("../../../../apps/web/server/api/account/presence.get")).default);
const write = standInHandler((await import("../../../../apps/web/server/api/account/presence.put")).default);

describe("an account's presence switch", () => {
  test("is shown until turned off, kept for that account alone, and turns on again", async () => {
    account = 1;
    expect(await read({ body: null })).toEqual({ shown: true });
    expect(await write({ body: { shown: false } })).toEqual({ shown: false });
    expect(await read({ body: null })).toEqual({ shown: false });

    account = 2;
    expect(await read({ body: null })).toEqual({ shown: true });

    account = 1;
    expect(await write({ body: { shown: true } })).toEqual({ shown: true });
    expect(await read({ body: null })).toEqual({ shown: true });
  });
});
