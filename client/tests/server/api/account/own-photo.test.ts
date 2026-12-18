import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../../support/globals";

import { useWebSql } from "../../../../apps/web/server/utils/db";
import { standInHandler } from "../../../support/route-handler";
import { scratchWebDatabase } from "../../../support/web-database";

// Whether each account shows its own photo beside its own messages (docs/accounts.md, 「Showing one's own photo」):
// shown until turned off, kept per account and read back by that account alone.

await scratchWebDatabase();

interface FakeEvent {
  body: unknown;
}

const globals: Record<string, unknown> = globalThis;
let user = "tester";

globalsRestoredAfter(["defineEventHandler", "fail", "readBody", "signedInUser", "useWebSql"]);
globals.defineEventHandler = (handler: unknown) => handler;
globals.signedInUser = async () => ({ name: user, id: null, administrator: false });
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
globals.readBody = async (event: FakeEvent) => event.body;
globals.useWebSql = useWebSql;

const read = standInHandler((await import("../../../../apps/web/server/api/account/own-photo.get")).default);
const write = standInHandler((await import("../../../../apps/web/server/api/account/own-photo.put")).default);

describe("an account's own photo switch", () => {
  test("is off until turned on, kept for that account alone, and goes off again", async () => {
    user = "tester";
    expect(await read({ body: null })).toEqual({ shown: false });
    expect(await write({ body: { shown: true } })).toEqual({ shown: true });
    expect(await read({ body: null })).toEqual({ shown: true });

    user = "guest";
    expect(await read({ body: null })).toEqual({ shown: false });

    user = "tester";
    expect(await write({ body: { shown: false } })).toEqual({ shown: false });
    expect(await read({ body: null })).toEqual({ shown: false });
    expect(await write({ body: { shown: true } })).toEqual({ shown: true });
  });

  test("refuses a value that is not a boolean, and keeps what it had", async () => {
    user = "tester";
    await expect(write({ body: { shown: "false" } })).rejects.toMatchObject({ statusCode: 400 });
    await expect(write({ body: {} })).rejects.toMatchObject({ statusCode: 400 });
    await expect(write({ body: null })).rejects.toMatchObject({ statusCode: 400 });
    expect(await read({ body: null })).toEqual({ shown: true });
  });
});
