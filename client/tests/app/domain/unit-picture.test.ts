import { describe, expect, test } from "bun:test";

import { unitAvatar } from "../../../apps/web/app/domain/organization";
import { pictureReads, pictureRoute, pictureWords } from "../../../apps/web/app/domain/picture-setting";

// A unit's own picture (docs/web.md, 「Profile photos」): the face a unit stands with is its picture where the account
// service carries one on the unit's reference, at the console's address of it, and its mark otherwise; it is set and
// deleted at the unit's own route, its way back offered only while a picture stands.

const at = (path: string): string => `/console${path}`;

describe("a unit's face", () => {
  test("is its picture, at the console's address of the one the account service carries", () => {
    const face = unitAvatar({ id: 7, name: "team-a", parent: 3, picture: "/units/7/picture?v=1700" }, at);

    expect(face).toMatchObject({ src: "/console/api/organization/units/7/picture?v=1700", alt: "team-a" });
  });

  test("is a company's building or a unit's people where it keeps no picture", () => {
    expect(unitAvatar({ id: 3, name: "company-a", parent: null }, at)).toEqual({ icon: "i-material-symbols-domain", alt: "company-a" });
    expect(unitAvatar({ id: 7, name: "team-a", parent: 3, picture: null }, at)).toEqual({ icon: "i-material-symbols-groups-outline", alt: "team-a" });
  });
});

describe("a unit's picture setting", () => {
  test("sets and deletes at the unit's own route, its way back to no picture", () => {
    expect(pictureRoute("unit", 7)).toBe("/api/organization/units/7/picture");
    expect(pictureWords("unit")).toMatchObject({ clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true });
    expect(pictureWords("room").toNone).toBeUndefined();
  });

  test("refreshes no shared read, the screen holding the unit reading the units again itself", () => {
    expect(pictureReads("unit")).toEqual([]);
  });
});
