import { describe, expect, test } from "bun:test";

import { keptOrganizationAddress, organizationViewOf } from "../../../apps/web/app/domain/organization-view";
import { ORGANIZATION_PATH } from "../../../apps/web/shared/paths";

describe("the kept organisation view", () => {
  test("takes a node, its unit where it is a company's, and a page", () => {
    expect(organizationViewOf({ node: "platform", unit: null, page: "agents" })).toEqual({ node: "platform", unit: null, page: "agents" });
    expect(organizationViewOf({ node: "me", page: "supply" })).toEqual({ node: "me", unit: null, page: "supply" });
    expect(organizationViewOf({ node: 7, unit: 12, page: "people" })).toEqual({ node: 7, unit: 12, page: "people" });
  });

  test("drops a unit beside a node that is no company", () => {
    expect(organizationViewOf({ node: "platform", unit: 12, page: "agents" })).toEqual({ node: "platform", unit: null, page: "agents" });
  });

  test("takes nothing whose node or page is not one the screen knows", () => {
    for (const node of ["elsewhere", 0, 7.5, "7"]) expect(organizationViewOf({ node, unit: null, page: "agents" })).toBeNull();
    for (const page of ["roles", "nowhere"]) expect(organizationViewOf({ node: 7, unit: null, page })).toBeNull();
    for (const held of [null, "text", []]) expect(organizationViewOf(held)).toBeNull();
  });

  test("opens at the address that names the node and the page, the first page naming none", () => {
    expect(keptOrganizationAddress({ node: "platform", unit: null, page: "agents" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "platform", tab: "agents" } });
    expect(keptOrganizationAddress({ node: 7, unit: 12, page: "organization" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "7", unit: "12" } });
    expect(keptOrganizationAddress({ node: "me", unit: null, page: "supply" })).toEqual({ path: ORGANIZATION_PATH, query: { company: "me", tab: "supply" } });
  });
});
