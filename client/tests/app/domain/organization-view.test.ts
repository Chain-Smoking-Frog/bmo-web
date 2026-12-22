import { describe, expect, test } from "bun:test";

import { keptOrganizationAddress, organizationViewOf } from "../../../apps/web/app/domain/organization-view";
import { ORGANIZATION_PATH } from "../../../apps/web/shared/paths";

describe("the kept organisation view", () => {
  test("takes a node, its unit where it is a company's, and a tab", () => {
    expect(organizationViewOf({ node: "platform", unit: null, tab: "agents" })).toEqual({ node: "platform", unit: null, tab: "agents" });
    expect(organizationViewOf({ node: "me", tab: "credits" })).toEqual({ node: "me", unit: null, tab: "credits" });
    expect(organizationViewOf({ node: 7, unit: 12, tab: "people" })).toEqual({ node: 7, unit: 12, tab: "people" });
  });

  test("drops a unit beside a node that is no company", () => {
    expect(organizationViewOf({ node: "platform", unit: 12, tab: "agents" })).toEqual({ node: "platform", unit: null, tab: "agents" });
  });

  test("takes nothing whose node or tab is not one the screen knows", () => {
    for (const node of ["elsewhere", 0, 7.5, "7"]) expect(organizationViewOf({ node, unit: null, tab: "agents" })).toBeNull();
    for (const tab of ["supply", "nowhere"]) expect(organizationViewOf({ node: 7, unit: null, tab })).toBeNull();
    for (const held of [null, "text", []]) expect(organizationViewOf(held)).toBeNull();
  });

  test("opens at the address that names the node and the tab, the first naming none", () => {
    expect(keptOrganizationAddress({ node: "platform", unit: null, tab: "agents" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "platform", tab: "agents" } });
    expect(keptOrganizationAddress({ node: 7, unit: 12, tab: "unit-tree" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "7", unit: "12" } });
    expect(keptOrganizationAddress({ node: "me", unit: null, tab: "credits" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "me", tab: "credits" } });
  });
});
