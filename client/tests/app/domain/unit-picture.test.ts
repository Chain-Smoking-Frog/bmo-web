import { describe, expect, test } from "bun:test";

import { permissionRows } from "../../../apps/web/app/domain/bmo-profile";
import { administratorTreeUnits, chosenLead, memberOrganizations, memberTreeUnits, organizationNodes, unitAvatar, unitLead } from "../../../apps/web/app/domain/organization";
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

describe("a list that shows or chooses units", () => {
  const company = { id: 2, name: "company-a", picture: "/units/2/picture?v=1600" };

  test("leads the organisation tree's node with its picture, and with its building or its people's mark without one", () => {
    const rows = [
      { id: 2, name: "company-a", picture: "/units/2/picture?v=1600" },
      { id: 3, name: "team-a", parent: 2, picture: "/units/3/picture?v=1700" },
      { id: 4, name: "part-a", parent: 3 },
      { id: 6, name: "company-b" }
    ];
    const nodes = organizationNodes(
      [
        { id: 2, name: "company-a", picture: "/units/2/picture?v=1600" },
        { id: 6, name: "company-b" }
      ],
      administratorTreeUnits(rows),
      at
    );
    const team = nodes[0]!.children![0]!;

    expect(nodes[0]).toMatchObject({ face: { src: "/console/api/organization/units/2/picture?v=1600" } });
    expect(nodes[0]!.icon).toBeUndefined();
    expect(team).toMatchObject({ face: { src: "/console/api/organization/units/3/picture?v=1700", alt: "team-a" } });
    expect(team.children![0]).toMatchObject({ icon: "i-material-symbols-groups-outline" });
    expect(team.children![0]!.face).toBeUndefined();
    expect(nodes[1]).toMatchObject({ icon: "i-material-symbols-domain" });
  });

  test("keeps a member's company's and units' pictures whichever read carries them", () => {
    const bare = { id: 2, name: "company-a" };
    const invite = [{ id: 4, name: "part-a", parent: 2, picture: "/units/4/picture?v=1800", company: bare }];
    const memory = [{ id: 2, name: "company-a", parent: null, picture: "/units/2/picture?v=1600", company, head: true }];

    expect(memberOrganizations(invite, memory.map((one) => one.company))).toEqual([company]);
    expect(memberTreeUnits(invite, memory).map((unit) => [unit.id, unit.picture])).toEqual([
      [4, "/units/4/picture?v=1800"],
      [2, "/units/2/picture?v=1600"]
    ]);
  });

  test("leads a select's choice and its control with the unit's picture, and with its mark without one", () => {
    const items = [
      { label: "company-a", value: "2", ...unitLead({ id: 2, name: "company-a", parent: null }, at) },
      { label: "team-a", value: "3", ...unitLead({ id: 3, name: "team-a", parent: 2, picture: "/units/3/picture?v=1700" }, at) }
    ];

    expect(items[0]).toEqual({ label: "company-a", value: "2", icon: "i-material-symbols-domain" });
    expect(chosenLead(items, "3")).toMatchObject({ avatar: { src: "/console/api/organization/units/3/picture?v=1700" } });
    expect(chosenLead(items, "2")).toEqual({ icon: "i-material-symbols-domain" });
    expect(chosenLead(items, "")).toEqual({});
  });

  test("carries a unit's picture onto its row of the BMO permission tree, a person's row carrying none", () => {
    const rows = permissionRows(
      {
        units: [{ id: 2, name: "company-a", parent: null, picture: "/units/2/picture?v=1600", setting: "allow", allowed: true }],
        people: [{ user: "8", name: "person-a", unit: 2, setting: "inherit", allowed: true }]
      },
      new Set([2])
    );

    expect(rows.map((row) => [row.key, row.picture])).toEqual([
      ["unit:2", "/units/2/picture?v=1600"],
      ["person:8", null]
    ]);
  });
});

describe("a unit's picture setting", () => {
  test("sets and deletes at the unit's own route, its way back to no picture", () => {
    expect(pictureRoute("unit", 7)).toBe("/api/organization/units/7/picture");
    expect(pictureWords("unit")).toMatchObject({ clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true });
    expect(pictureWords("room").toNone).toBeUndefined();
  });

  test("of an agent and of one's own leads back to no picture, since nothing stands in for either", () => {
    for (const kind of ["agent", "own"] as const) {
      expect(pictureWords(kind)).toMatchObject({ note: "picture.label.face_note", clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true });
    }
  });

  // docs/web.md, 「Profile photos」: one's own picture is kept by the account service, not in the receiver's slot.
  test("of one's own is set at the account's own route, whatever sender it shows under", () => {
    expect(pictureRoute("own", 41)).toBe("/api/account/picture");
  });

  test("refreshes no shared read, the screen holding the unit reading the units again itself", () => {
    expect(pictureReads("unit")).toEqual([]);
  });
});
