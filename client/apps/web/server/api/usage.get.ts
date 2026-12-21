import { signedInUser } from "../utils/accounts";
import { peopleUsages, personUsageView, platformUsage, providerLabels, roadUsages, workerContexts, workerUsages } from "../utils/usage";
import { standsOnItsOwnRoad } from "#shared/axes";

import type { UsageView } from "#shared/types";

// The week a worker's figures cover.
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// What the reader's own logins have left, and for an administrator the workers spent, the providers' roads that keep a
// balance, the platform's supply and each person's own logins (docs/web.md, 「Usage in the title bar」). Everyone's own part is the same read:
// the logins the agency answers them `owner` of in the relations, and nothing of another person's, an administrator
// included; an administrator's panel adds the platform's providers that keep a balance on their own road, filtered
// against the first of their own logins, which is the slot their panel reads first. The administrator's platform
// screens read the platform's part apart: the provider the chat runs on from the default answerer's own `provider`,
// its login and the accounts' names from the agency's fallback answer, each account's own window from its account
// list, and each worker's week from its usage grouped by worker (docs/boundary.md, 「Gaps the console meets」). An
// account the owner switched off, or one on a provider switched off, is left out of it: the providers' own switches
// are read from the agency's provider list, which also gives every provider the label it stands under. The same list
// names each provider's own road that keeps a balance, with the request allowance read beside it. A list that does
// not answer fails the read.
export default defineEventHandler(async (event): Promise<UsageView> => {
  const signed = await signedInUser(event);
  const owned = { params: { query: { owned: true } } };
  const [ownFallback, ownAccounts, providerPage] = await Promise.all([
    agencyCall(agency(event).GET("/fallback", owned)),
    agencyCall(agency(event).GET("/accounts", owned)),
    agencyCall(agency().GET("/providers"))
  ]);
  const allProviders = providerPage.items;
  const labels = providerLabels(allProviders);
  const own = personUsageView(ownFallback, ownAccounts.items, labels);

  if (!signed.administrator) return own;

  const after = Date.now() - WEEK_MS;
  const [fallback, accounts, usage, supervisors, answerer] = await Promise.all([
    agencyCall(agency(event).GET("/fallback")),
    agencyCall(agency(event).GET("/accounts")),
    agencyCall(agency().GET("/usage", { params: { query: { groupBy: "agent", after } } })),
    // The provider the chat agent runs on is the default answerer's own.
    agencyCall(agency().GET("/supervisors")).then((page) => page.items),
    defaultAnswerer()
  ]);
  // A custom provider answers the registry's quota and goes out on its road, so it stands no group of its own.
  const providers = allProviders.filter(standsOnItsOwnRoad);
  const chatProvider = supervisors.find((supervisor) => supervisor.name === answerer)?.provider ?? null;

  const providersOff = new Set(providers.filter((provider) => provider.enabled === false).map((provider) => provider.name));

  return {
    ...own,
    roads: roadUsages(providers, own.active),
    agents: workerUsages(usage),
    contexts: workerContexts(usage),
    platform: platformUsage(fallback, accounts.items, labels, chatProvider, providersOff, providers),
    people: peopleUsages(fallback, accounts.items, labels, providersOff)
  };
});
