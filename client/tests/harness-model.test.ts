import { afterEach, describe, expect, test } from "bun:test";

import { listUsers } from "../apps/web/server/utils/account-service";
import { bringModelIntoForce } from "./support/account-model";
import { standInAccountService, type StandIn } from "./support/account-service";

// The account model on a console stood for checking (docs/checks.md, 「The account model on a scratch console」): a
// fresh account service has its data move written as the console stands, so an organisation read answers rather
// than `not-in-force`, and one already in force is left as it stands.

const ADMINISTRATOR = { key: "1", role: "administrator" as const };
let service: StandIn | null = null;

afterEach(() => {
  service?.stop();
  service = null;
});

function fresh(inForce: boolean): { service: StandIn; options: { address: string; token: string } } {
  service = standInAccountService({ inForce, users: [{ id: 1, name: "agent-a", administrator: true }] });

  return { service, options: { address: service.address, token: service.token } };
}

describe("a scratch console's account model", () => {
  test("a fresh service has its first account made and the move written, so an organisation read answers", async () => {
    const { service, options } = fresh(false);
    const made: string[] = [];

    await expect(listUsers(ADMINISTRATOR, options)).rejects.toMatchObject({ status: 503, code: "not-in-force" });

    const written = await bringModelIntoForce(async () => void made.push("agent-a"), [7], options);

    expect(written).toBe(true);
    expect(made).toEqual(["agent-a"]);
    expect(service.moves).toEqual([{ ownerSenders: [7] }]);
    expect((await listUsers(ADMINISTRATOR, options)).map((user) => user.name)).toEqual(["agent-a"]);
  });

  test("a service already in force makes no account and writes no move", async () => {
    const { service, options } = fresh(true);
    let asked = false;

    expect(await bringModelIntoForce(async () => void (asked = true), [], options)).toBe(false);
    expect(asked).toBe(false);
    expect(service.moves).toEqual([]);
  });
});
