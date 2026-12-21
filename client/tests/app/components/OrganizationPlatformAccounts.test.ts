import { describe, expect, test } from "bun:test";

import { ORGANIZATION_TABS, organizationLinkAddress } from "../../../apps/web/app/domain/organization";
import { ACCOUNTS_ADDRESS, PLATFORM_NODE } from "../../../apps/web/shared/paths";

// The platform's Claude accounts on the organisation screen's supply tab with the platform chosen, and a provider's key
// on the providers tab, read from the files that ship (docs/web.md, 「System and organisation」, the supply tab and the
// providers tab).

const credentials = await Bun.file(new URL("../../../apps/web/app/components/OrganizationPlatformAccounts.vue", import.meta.url)).text();
const providers = await Bun.file(new URL("../../../apps/web/app/components/OrganizationProviders.vue", import.meta.url)).text();
const settings = await Bun.file(new URL("../../../apps/web/app/components/ProviderSettingsDialog.vue", import.meta.url)).text();
const workspace = await Bun.file(new URL("../../../apps/web/app/components/ProviderWorkspace.vue", import.meta.url)).text();
const accounts = await Bun.file(new URL("../../../apps/web/app/components/AgentsAccounts.vue", import.meta.url)).text();

describe("a provider that reads its own key from a file", () => {
  test("says on the providers table whether the file stands, and is set in its settings, not on the platform's supply", () => {
    expect(providers).toContain('id: "key"');
    expect(providers).toContain("row.original.keyFile === null");
    expect(providers).toContain('$t("agents.label.key_held"');
    expect(providers).toContain('$t("agents.label.key_missing")');
    expect(providers).toContain("refreshKeys()");
    expect(credentials).not.toContain("keyFile");
    expect(credentials).not.toContain("data-platform-keys");
  });

  test("is set in place for every provider naming a plain key file, taking a workspace or not", () => {
    expect(settings).toContain("secretNameIsPlain(props.provider.keyFile)");
    expect(settings).toContain("<ProviderKey");
    expect(settings.match(/<ProviderKey [^>]*>/)![0]).not.toContain("takesWorkspace");
    expect(workspace).not.toContain("/api/secrets");
  });
});

describe("a new Claude login", () => {
  test("is added neither from the accounts heading nor from the tab row", () => {
    expect(accounts).not.toContain("data-account-add");
    expect(accounts).not.toContain("openAdd");
    expect(credentials).not.toContain("defineExpose");
  });
});

// The title bar's usage panel leads here (docs/web.md, 「Usage in the title bar」), so the group answers to an address of
// its own on the tab it stands on.
describe("the Claude accounts group", () => {
  test("is named by an address on the supply credentials section with the platform chosen, the section the accounts stand on", () => {
    const [path, group] = ACCOUNTS_ADDRESS.split("#");
    const section = ORGANIZATION_TABS.find((tab) => tab.value === "supply-credentials")!;
    const address = organizationLinkAddress(PLATFORM_NODE, {}, "supply-credentials");

    expect(section.links?.platform?.toString()).toContain("OrganizationPlatformSupplyCredentials.vue");
    expect({ path, group }).toEqual({ path: `${address.path}?company=${address.query.company}&tab=${address.query.tab}`, group: "accounts" });
  });

  test("answers to that address and brings itself into view where the address names it", () => {
    expect(accounts).toContain('<section :id="ACCOUNTS_GROUP"');
    expect(accounts).toContain("if (route.hash === `#${ACCOUNTS_GROUP}`) document.getElementById(ACCOUNTS_GROUP)?.scrollIntoView(");
  });
});
