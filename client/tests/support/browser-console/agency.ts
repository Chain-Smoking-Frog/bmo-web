// The agency's stand-in: the routes it answers.

import { ASKED_RUN, askedRunLogAnswer } from "../asked-run";
import { jobLogAnswer } from "../job-log";
import { roleLogAnswer } from "../role-log";
import { usageItemsAnswer } from "../usage-items";
import { activity, ACTIVITY_AGENT, activityRun, activitySession, adminUsers, agencyRepositories, agencySettings, catalogueEntry, catalogueView, changeSupervisor, coversProvider, CREDENTIAL_AGENT, credentialRoads, credentialsAnswer, customProvider, customProviders, customRefusal, declarationsAnswer, entries, FIGURE_SETTINGS, filedUnderAdministrator, gatewayMembers, guideAdministrator, heldRepositories, heldSupervisor, localAiAnswers, localAiOwners, localAis, models, organisationSupplyAnswer, ownAgentsAnswer, ownedBmo, ownerAsked, ownLogins, ownNoneAccount, ownRolesAnswer, ownSupplyOnly, peakWrite, personalKeys, personAsking, personNodes, platformItems, provider, reachPerson, removalConfirmations, repository, restHoursAnswer, ROLES, subjectSupervisors, supervisor, unitRepositories, unitSpan, usageAccounts, usageFallback, uses, withheldModelsAnswer } from "./agency-answers";
import { namesAccount, personalAccount } from "./personal-screens";
import { LINE_AT, overlayAccount, OWN_BMO, OWN_BMO_PERSON, ownBmoAccount, OWNER_CHAT, PRIVATE_ACCOUNT, UNREAD_CHAT } from "./rooms";
import { notFound, silentStream, state, type UnitAnswer } from "./state";

export const agencyUnit: UnitAnswer = async (path, request) => {
  if (path === "/person-nodes") return Response.json({ items: personNodes, more: false });
  // No pipeline stands, so the pipeline screen draws its empty editor.
  if (path === "/pipelines" && request.method === "GET") return Response.json({ default: "standard", pipelines: [] });
  // A reader's own screens' session, issued for the personal-screens and personal-names accounts alone.
  const screened = /^\/personal-apps\/([^/]+)\/screen-session$/.exec(path)?.[1];

  if (screened !== undefined && request.method === "POST") {
    return screened === personalAccount || screened === namesAccount
      ? Response.json({ token: `screen-${screened}`, expiresAt: Date.now() + 600_000 }, { status: 201 })
      : Response.json({ code: "no-runner", error: "the account has no PC its personal apps run on" }, { status: 409 });
  }

  // A long job's log, read by the job from the TODO panel (tests/support/job-log.ts).
  const jobLog = jobLogAnswer(new URL(request.url));

  if (jobLog !== null) return jobLog;

  // A role's log of several agents, one of them running a job, read from its agent's state cell (tests/support/role-log.ts).
  const roleLog = roleLogAnswer(new URL(request.url));

  if (roleLog !== null) return roleLog;

  // The seeker role's log, which its asked run in the sidebar opens at that run (tests/support/asked-run.ts).
  const askedLog = askedRunLogAnswer(new URL(request.url));

  if (askedLog !== null) return askedLog;

  const organisationSupply = await organisationSupplyAnswer(path, request);

  if (organisationSupply !== null) return organisationSupply;

  const declarations = await declarationsAnswer(path, request);

  if (declarations !== null) return declarations;

  const withheld = await withheldModelsAnswer(path, request);

  if (withheld !== null) return withheld;

  const own = (await restHoursAnswer(path, request)) ?? (await ownAgentsAnswer(path, request)) ?? (await ownRolesAnswer(path, request));

  if (own !== null) return own;

  // A person's own usage items (tests/support/usage-items.ts).
  const usageItems = await usageItemsAnswer(path, request);

  if (usageItems !== null) return usageItems;

  // A person's own keys, added, listed and taken away as the agency keeps them.
  const owner = request.headers.get("owner-key") ?? "";

  if (path === "/personal-supply" && request.method === "GET") return Response.json({ items: personalKeys.get(owner) ?? [] });
  if (path === "/personal-supply" && request.method === "POST") {
    const body = (await request.json()) as { road?: string; secret?: string };
    const held = personalKeys.get(owner) ?? [];
    const added = { id: `key-${owner}-${held.length + 1}-${Date.now()}`, road: body.road ?? "", secret: body.secret ?? "", place: held.length + 1, enabled: true, refusedAt: null, addedAt: Date.now() };

    personalKeys.set(owner, [...held, added]);

    return Response.json(added, { status: 201 });
  }
  const personalKey = /^\/personal-supply\/([^/]+)$/.exec(path)?.[1];

  if (personalKey !== undefined && request.method === "DELETE") {
    personalKeys.set(owner, (personalKeys.get(owner) ?? []).filter((one) => one.id !== decodeURIComponent(personalKey)));

    return new Response(null, { status: 204 });
  }

  if (path === "/supply-sources") {
    const only = ownSupplyOnly.has(owner);
    const own = (personalKeys.get(owner) ?? []).length + (localAis.get(owner) ?? []).length > 0;

    return Response.json({ personal: true, platform: !only, organisation: false, organisationSupply: false, personalOnly: only, ownSupply: own, localAi: localAiOwners.has(owner) });
  }

  // A source tried for the start guide: the stand-in's providers always answer; a person's local AI answers where it
  // is the one standing in, tried before it is kept or named as one they keep.
  if (path === "/supply-test" && request.method === "POST") {
    const body = (await request.json()) as { road?: string; model?: string; local?: { url?: string } };

    if (body.road === "registered" && localAiOwners.has(owner)) {
      // A registration is named by its key or by its name alone, as the agency reads either.
      const kept = (localAis.get(owner) ?? []).find((one) => one.model === body.model || one.model === `registered::${body.model ?? ""}`);
      const ok = body.local !== undefined ? localAiAnswers(body.local.url) : kept !== undefined;
      const reasonCode = ok ? null : body.local !== undefined ? "unreachable" : "no-source";

      return Response.json({ road: body.road, ok, reasonCode, reason: ok ? null : reasonCode });
    }

    return Response.json({ road: body.road ?? "", ok: true, reasonCode: null, reason: null });
  }

  // A person's own local AIs, kept, switched and taken away as the agency keeps them.
  if (path === "/personal-models" && request.method === "GET") {
    return Response.json({ allowed: localAiOwners.has(owner), items: localAis.get(owner) ?? [] });
  }

  const localAi = /^\/personal-models\/([^/]+)$/.exec(path)?.[1];

  if (localAi !== undefined) {
    const name = decodeURIComponent(localAi);
    const held = localAis.get(owner) ?? [];

    if (request.method === "PUT") {
      if (!localAiOwners.has(owner)) return Response.json({ error: "withheld", code: "personal-local-ai-withheld" }, { status: 403 });

      const body = (await request.json()) as { url?: string; modelName?: string; keyName?: string | null };
      const kept = { name, model: `registered::u${owner}-${name}`, url: body.url ?? "", modelName: body.modelName ?? "", keyName: body.keyName ?? null, contextTokens: 32768, enabled: true, addedAt: Math.floor(Date.now() / 1000) };

      localAis.set(owner, [...held.filter((one) => one.name !== name), kept]);

      return Response.json(kept, { status: held.some((one) => one.name === name) ? 200 : 201 });
    }

    if (request.method === "PATCH") {
      const body = (await request.json()) as { enabled?: boolean };
      const changed = held.map((one) => (one.name === name ? { ...one, enabled: body.enabled === true } : one));

      localAis.set(owner, changed);

      return Response.json(changed.find((one) => one.name === name) ?? {});
    }

    if (request.method === "DELETE") {
      localAis.set(owner, held.filter((one) => one.name !== name));

      return new Response(null, { status: 204 });
    }
  }

  // The account service registers its supply hook as it starts, and takes it away as it stops.
  if (path === "/hooks/supply" && (request.method === "PUT" || request.method === "DELETE")) return new Response(null, { status: 204 });

  // The two axes and the places: two supervisors, a handful of roles with runs going and waiting, and the
  // repositories.
  // The deployment's own read, carrying no owner, holds as well the BMO a fixture person owns, so their own-BMO
  // section stands; what a signed-in reader is answered holds the two supervisors alone. Each private room the
  // receiver's stand-in names stands under the BMO of the account it is whose: the room-overlay fixture's own, and
  // the other private room's account's, whose room the reader only reads (tests/browser/room-overlay.test.ts).
  if (path === "/supervisors") {
    const said = ownerAsked(request);

    // A scoped read answers only what stands there: an account's own rows at an account, and nothing under a unit,
    // since no supervisor the stand-in holds is filed under one.
    if (said.account !== null || said.unit !== null) {
      const rows = [
        ...(ownedBmo === null ? [] : [supervisor("agent-own", "Agent Own", { ownerAccount: ownedBmo })]),
        ...(overlayAccount === null ? [] : [supervisor("overlay-bmo", "Overlay BMO", { ownerAccount: overlayAccount })]),
        supervisor("private-bmo", "Private BMO", { ownerAccount: PRIVATE_ACCOUNT }),
        ...(ownBmoAccount === null ? [] : [supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount })]),
        ...(reachPerson === null ? [] : [supervisor("reach-bmo", "Reach BMO", { ownerAccount: reachPerson })]),
        ...subjectSupervisors()
      ];

      if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

      return Response.json({ items: [], more: false });
    }

    const owned =
      request.headers.get("owner-key") === null
        ? [
            ...(ownedBmo === null ? [] : [supervisor("agent-own", "Agent Own", { ownerAccount: ownedBmo })]),
            ...(overlayAccount === null ? [] : [supervisor("overlay-bmo", "Overlay BMO", { ownerAccount: overlayAccount })]),
            supervisor("private-bmo", "Private BMO", { ownerAccount: PRIVATE_ACCOUNT })
          ]
        : [];
    // A person's own BMO stands in the list asked for them as the agency answers a member their own rows.
    const asker = request.headers.get("owner-key");
    const ownRoom = ownBmoAccount !== null && (asker === null || asker === String(ownBmoAccount)) ? [supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount })] : [];
    // The reach file's person is answered their own BMO the same way, which their own agents table lists
    // (tests/browser/organization-agent-reaches.test.ts).
    const ownReach = reachPerson !== null && asker === String(reachPerson) ? [supervisor("reach-bmo", "Reach BMO", { ownerAccount: reachPerson })] : [];

    // The account whose own node holds no agent is handed none of the deployment's either, though it administers, and
    // the reach file's person, a member, is handed their own row alone, as the agency answers a member.
    const deployment =
      asker !== null && (asker === ownNoneAccount || (reachPerson !== null && asker === String(reachPerson))) ? [] : [heldSupervisor("agent-a", request), heldSupervisor("agent-c", request)];

    // The person-agents file's person's supervisors stand for the deployment's own read and an administrator's.
    const subjects = asker === null || adminUsers.has(asker) ? subjectSupervisors() : [];

    return Response.json({ items: [...deployment, ...owned, ...ownRoom, ...ownReach, ...subjects], more: false });
  }
  // One agent of a role changed as the agency changes it: a label another agent is shown by or keyed as, case
  // aside, refused 409 `label-taken` with no field, every other field laid over the seat (the agency's
  // `docs/role-agents.md`, 「Changing the agents」).
  const agentChanged = /^\/role-agents\/([^/]+)$/.exec(path);

  if (agentChanged !== null && request.method === "PATCH") {
    const name = decodeURIComponent(agentChanged[1]!);
    const held = ROLES.flatMap((one) => one.agents as Record<string, unknown>[]);
    const agent = held.find((one) => one.name === name);

    if (agent === undefined) return notFound();

    const body = (await request.json()) as Record<string, unknown>;
    const label = typeof body.label === "string" ? body.label.toLowerCase() : null;
    const alike = (one: Record<string, unknown>): boolean => one.name === label || (typeof one.label === "string" && one.label.toLowerCase() === label);

    if (label !== null && held.some((one) => one !== agent && alike(one))) return Response.json({ code: "label-taken", error: "another agent reads alike" }, { status: 409 });

    Object.assign(agent, body);

    return Response.json(agent);
  }

  // The node's own agents of the roles, read apart from the roles: the seats the stand-in holds stand under no unit,
  // so a scoped read answers none, as the agency answers no agent reached there.
  if (path === "/role-agents" && request.method === "GET") return Response.json({ items: [], more: false });
  if (path === "/roles") return Response.json({ roles: ROLES.map((one) => ({ ...one, agents: (one.agents as Record<string, unknown>[]).map((agent) => filedUnderAdministrator(agent, request)) })), bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }, { name: "web.sites", code: "web-sites", label: "Site tools" }], lines: ["worker", "search", "browse", "translate"] });
  if (/^\/roles\/[^/]+\/sessions$/.test(path)) {
    return Response.json({
      items: [{ id: 2, sessionId: "session-b", path: "/srv/checkouts/repo-a", provider: "claude-code", model: "claude-opus-5-5", effort: "high", account: null, openedAt: Date.now() - 60_000, lastAnsweredAt: Date.now() - 5_000, runs: 3, context: { tokens: 42_000, share: 0.21 }, valid: true }],
      more: false
    });
  }
  // A unit's own repositories, added under it and removed as the agency keeps them (the agency's
  // `docs/repositories.md`, 「An organisation's repository」).
  if (path === "/repositories" && request.method === "POST") {
    const body = (await request.json()) as { name: string; label: string | null; path: string; ownerUnit?: number | null };

    // An add naming no unit is the caller's own row: one carrying a person's key, whatever role it names, filed under
    // their account, the administrator's and the platform's under none (the agency's `docs/api.md`, 「Who a caller
    // acts for」); one naming a unit stands under it.
    const caller = request.headers.get("owner-key");
    const member = caller !== null && caller !== "" && caller !== String(state.adminUser);
    const own = member ? { ownerAccount: Number(caller) } : {};
    const added = repository(body.name, body.label ?? body.name, body.ownerUnit === undefined || body.ownerUnit === null ? { path: body.path, label: body.label, ...own } : { path: body.path, ownerUnit: body.ownerUnit, label: body.label });

    (body.ownerUnit === undefined || body.ownerUnit === null ? agencyRepositories : unitRepositories).set(body.name, added);

    return Response.json(added, { status: 201 });
  }
  // A repository's removal, taken in the agency's two calls (its `docs/repositories.md`, 「Removing a repository」):
  // a job holding a checkout refuses either call; the call naming no confirmation takes nothing away and answers
  // what the removal would take with a confirmation and when it lapses; the call naming one removes the row, and a
  // confirmation unknown, used already, or standing for another repository is refused.
  const removalAsked = /^\/repositories\/([^/]+)$/.exec(path);

  if (removalAsked !== null && request.method === "DELETE") {
    const name = decodeURIComponent(removalAsked[1]!);
    const held = unitRepositories.get(name) ?? agencyRepositories.get(name);

    if (held === undefined) return Response.json({ code: "not-found", error: `There is no repository ${name}.` }, { status: 404 });

    const checkouts = held.checkouts;

    if (Array.isArray(checkouts) && checkouts.some((one) => (one as { job?: unknown }).job !== null && (one as { job?: unknown }).job !== undefined)) {
      return Response.json({ code: "conflict", error: `A job holds a checkout of ${name}.` }, { status: 409 });
    }

    const confirmation = new URL(request.url).searchParams.get("confirmation");

    if (confirmation === null) {
      const token = `confirm-${name}-${[...removalConfirmations.values()].filter((one) => one.repository === name).length + 1}`;

      removalConfirmations.set(token, { repository: name, checkouts });

      return Response.json(
        {
          code: "confirmation-required",
          error: `Removing ${name} takes away its registration and every checkout listed; nothing is removed yet.`,
          next: `Call again naming confirmation=${token} before it lapses to remove ${name}.`,
          repositoryName: name,
          checkouts,
          confirmation: token,
          expiresAt: Date.now() + 600_000
        },
        { status: 428 }
      );
    }

    const issued = removalConfirmations.get(confirmation);

    if (issued === undefined || issued.repository !== name) return Response.json({ code: "confirmation-mismatch", error: `The confirmation does not stand for removing ${name}.` }, { status: 409 });

    removalConfirmations.delete(confirmation);
    unitRepositories.delete(name);
    agencyRepositories.delete(name);

    return new Response(null, { status: 204 });
  }
  // A repository's change is answered as the agency keeps it, nothing kept past the answer but a unit's own
  // repository's, which stands changed; an umbrella left with a node checkout is refused as the agency refuses it.
  if (/^\/repositories\/[^/]+$/.test(path) && request.method === "PATCH") {
    const name = decodeURIComponent(path.slice("/repositories/".length));
    const held = heldRepositories().find((one) => one.name === name) ?? unitRepositories.get(name);

    if (held === undefined) return Response.json({ code: "not-found", error: `There is no repository ${name}.` }, { status: 404 });

    const changed = { ...held, ...((await request.json()) as Record<string, unknown>) };
    const nodeCheckouts = (held.checkouts as { kind: string }[]).some((one) => one.kind === "node");

    if (changed.umbrella === true && nodeCheckouts) {
      return Response.json({ code: "umbrella", error: "An umbrella takes no node checkouts.", field: "umbrella" }, { status: 400 });
    }

    if (unitRepositories.has(name)) unitRepositories.set(name, changed);

    return Response.json(changed);
  }
  if (path === "/repositories") {
    const said = ownerAsked(request);
    const rows = [...heldRepositories(), ...unitRepositories.values()];

    if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

    if (said.unit !== null) {
      const below = await unitSpan(said.unit, said.subtree, request);

      return Response.json({ items: rows.filter((one) => below.has(one.ownerUnit as number)), more: false });
    }

    return Response.json({ items: rows.map((row) => filedUnderAdministrator(row, request)), more: false });
  }
  if (path === "/slot-requests" && request.method === "GET") return Response.json({ items: [], more: false });
  if (path === "/slots") {
    // The worker's runs, each on the agent of the role it was let in on: a job's, which opens by the job's run, and
    // one its asker named the work of. The seeker's run is one no job carries, named by what it was asked to do. The
    // worker keeps one slot more by a reservation.
    const runs = (name: string): Record<string, unknown>[] =>
      name === "worker"
        ? [
            { token: "slot-a", role: "worker", path: "/srv/checkouts/repo-a", provider: "claude-code", model: "claude-opus-5-5", source: "job", since: Date.now() - 90_000, runName: "job-7", session: null, jobId: 7, title: "Item 12", agent: "worker-01" },
            { token: "slot-b", role: "worker", path: "/srv/checkouts/repo-a-w2", provider: "claude-code", model: "claude-opus-5-5", source: "ask", since: Date.now() - 30_000, runName: "ask-b", session: null, jobId: null, title: "Look into a thing", agent: "worker-02" }
          ]
        : name === ASKED_RUN.role
          ? [
              { token: "slot-c", role: ASKED_RUN.role, path: "/srv/scratch", provider: "claude-code", model: "claude-opus-5-5", source: "ask", since: ASKED_RUN.since, runName: ASKED_RUN.run, session: null, jobId: null, title: ASKED_RUN.title, agent: ASKED_RUN.agent }
            ]
          : [];

    return Response.json({ items: ROLES.map((one) => ({ role: one.name, maxConcurrent: one.maxConcurrent, active: one.running, reserved: one.name === "worker" ? 1 : 0, waiting: one.waiting, runs: runs(String(one.name)) })) });
  }
  // The rooms a supervisor spoke in.
  if (/^\/supervisors\/[^/]+\/rooms$/.test(path)) {
    return Response.json({
      items: [
        { roomId: OWNER_CHAT, runs: 12, lastRunId: 41, lastRunUnit: "chat-41", lastStartedAt: Date.now() - 120_000, lastFinishedAt: Date.now() - 100_000 },
        { roomId: UNREAD_CHAT, runs: 3, lastRunId: 38, lastRunUnit: "chat-38", lastStartedAt: Date.now() - 3_600_000, lastFinishedAt: Date.now() - 3_590_000 }
      ],
      more: false
    });
  }
  if (/^\/supervisors\/[^/]+$/.test(path)) {
    const name = decodeURIComponent(path.slice("/supervisors/".length));

    if (request.method !== "PATCH" && name === OWN_BMO && ownBmoAccount !== null) {
      return Response.json(supervisor(OWN_BMO, `${OWN_BMO_PERSON} Dear`, { ownerAccount: ownBmoAccount }));
    }

    return request.method === "PATCH" ? await changeSupervisor(name, request) : Response.json(heldSupervisor(name, request));
  }
  if (/^\/supervisors\/[^/]+\/road$/.test(path)) {
    const name = decodeURIComponent(path.slice("/supervisors/".length, -"/road".length));

    const { provider, model, effort, thinking } = heldSupervisor(name);
    // The room-scope supervisor's road cannot take a send now; the default answerer's can.
    const closed = name === "agent-c";

    return Response.json({ supervisor: name, provider, model, effort, thinking, answers: !closed, reason: closed ? "The provider's quota is spent." : null });
  }
  if (path === "/nodes") {
    return Response.json({
      items: [
        { name: "node-a", label: "Node A", kind: "ssh", role: null, state: "connected", checkedAt: null, takesJobs: true, jobsRefusal: null },
        { name: "node-b", label: "Node B", kind: "ssh", role: null, state: "connected", checkedAt: null, takesJobs: true, jobsRefusal: null },
        { name: "node-c", label: "Node C", kind: "jake", role: null, state: "connected", checkedAt: null, takesJobs: false, jobsRefusal: "A node reached through a hub has no SSH route." }
      ],
      more: false
    });
  }
  if (path === "/providers" && guideAdministrator !== null && request.headers.get("owner-key") === guideAdministrator) {
    return Response.json({
      items: [
        provider("claude-code", "Claude Code"),
        provider("deepseek", "DeepSeek", { gateway: true, ownersEngine: false, reason: "The key is not set.", reasonCode: "deepseek-key-unset", keyFile: "deepseek.key" }),
        provider("registered", "Registered models", { registered: true, gateway: true, reason: "No registration is offered.", reasonCode: "registered-none" })
      ],
      more: false
    });
  }
  if (path === "/providers" && request.method === "POST") {
    const body = (await request.json()) as Record<string, unknown>;

    if (["claude-code", "deepseek", "registered"].includes(String(body.name)) || customProviders.has(String(body.name))) {
      return Response.json({ code: "provider-name-taken", error: "another provider holds the name" }, { status: 409 });
    }

    const refused = customRefusal(body);

    if (refused !== null) return refused;

    const made = customProvider(body, null);

    customProviders.set(String(made.name), made);

    return Response.json(made, { status: 201 });
  }
  const peakNamed = /^\/peak-hours(?:\/(\d+))?$/.exec(path);

  if (peakNamed !== null) {
    const written = await peakWrite(state.platformPeaks, peakNamed[1], request);

    state.platformPeaks = written.held;

    return written.answer;
  }
  const customNamed = /^\/providers\/([^/]+)$/.exec(path);

  if (customNamed !== null && (request.method === "PATCH" || request.method === "DELETE")) {
    const name = decodeURIComponent(customNamed[1]!);
    const held = customProviders.get(name);

    if (held === undefined) {
      if (request.method === "PATCH") {
        const body = (await request.json()) as Record<string, unknown>;

        if (Object.keys(body).some((field) => field !== "enabled" && field !== "workspace")) return Response.json({ code: "built-in", error: "a built-in provider is switched alone" }, { status: 409 });

        return Response.json(provider(name, name, body));
      }

      return Response.json({ code: "built-in", error: "a built-in provider is never removed" }, { status: 409 });
    }
    if (request.method === "DELETE") {
      customProviders.delete(name);

      return new Response(null, { status: 204 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const refused = customRefusal({ protocol: held.protocol, ...body, addresses: body.addresses ?? held.addresses });

    if (refused !== null) return refused;

    const changed = customProvider(body, held);

    customProviders.set(name, changed);

    return Response.json(changed);
  }
  if (path === "/providers") {
    return Response.json({
      items: [
        ...[
        provider("claude-code", "Claude Code", { takesAdvisor: true, advisorWords: ["fable", "opus", "sonnet"], takesSubagentModel: true, subagentModelWords: ["haiku", "opus", "sonnet"] }),
        provider("deepseek", "DeepSeek", {
          gateway: true,
          ownersEngine: false,
          quota: { left: null, window: null, balance: 12.5, currency: "USD", balanceSeenAt: Math.floor(LINE_AT / 1000) - 120, requests: { used: 12, limit: 1_000, left: 988, scope: "free-models" }, resetsAt: null }
        }),
        provider("registered", "Registered models", { registered: true, gateway: true, lines: ["chat", "worker"], quota: null })
        ],
        ...customProviders.values()
      ].map((one) => ({ ...one, peakHours: state.platformPeaks.filter((window) => coversProvider(window, String(one.name))) })),
      more: false
    });
  }
  const offered = /^\/provider-models\/([^/]+)$/.exec(path);

  if (offered !== null) {
    const named = decodeURIComponent(offered[1]!);
    const ids = named === "registered" ? ["model-a"] : named === "deepseek" ? ["deepseek-v4-pro", "deepseek-flash"] : ["claude-opus-5-5", "claude-sonnet-5"];

    // What each model declares: the registration and the road's members their thinking and ceiling, the Claude CLI's
    // catalogue none.
    const declared = (at: number) => (named === "claude-code" ? { thinking: null, answerTokens: null } : { thinking: at === 0, answerTokens: 32_768 });

    return Response.json({ provider: named, models: ids.map((id, at) => ({ id, efforts: [], free: false, inService: at === 0, ...declared(at) })), staleReadAt: null });
  }
  // A session's reset asked (the agency's docs/api.md, 「Sessions」): agent-a holds its one session, any other agent
  // none, refused about the field `session`; an ask naming no asker is refused (tests/browser/session-acts.test.ts).
  if (path === "/session-reset" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (typeof body.by !== "string") return Response.json({ code: "bad-request", error: "a reset names who asked" }, { status: 400 });
    if (body.agent !== "agent-a") return Response.json({ error: "no session of that agent", field: "session" }, { status: 400 });

    return Response.json({ id: "agent-a", agentName: "agent-a", scope: "agent", roomId: null, provider: "claude-code", model: "claude-opus-5-5", place: null, generation: 2, holder: null, prefixChangeReason: null, options: {}, context: null, foldsItself: false, supervisor: "agent-a", role: null });
  }
  if (path === "/sessions" || path === "/runs") {
    const mine = activity.account !== 0 && new URL(request.url).searchParams.get("agentName") === ACTIVITY_AGENT;

    return Response.json({ items: mine ? [path === "/runs" ? activityRun() : activitySession()] : [], more: false });
  }
  // The tools and skills with who uses each (the agency's docs/api.md, 「platform items」): an app's tool, the system's
  // own and a skill, so the apps tab stands every kind (tests/browser/organization-apps.test.ts).
  if (path === "/platform-items") return Response.json({ items: platformItems });
  if (/^\/personal-apps\/[^/]+$/.test(path) && request.method === "GET") return Response.json({ items: [], reached: false });
  if (path === "/jobs") return Response.json({ items: [], more: false });
  if (path === "/log-lines") return Response.json({ items: [], more: false });
  if (path === "/prompt-documents") return Response.json({ items: [], more: false });

  if (path === "/events") return silentStream();
  if (path === "/credentials" && request.method === "GET") return Response.json(credentialsAnswer(request));
  const credentialRoad = /^\/role-agents\/([^/]+)\/roads\/(\d+)$/.exec(path);

  if (credentialRoad !== null && request.method === "PATCH" && decodeURIComponent(credentialRoad[1]!) === CREDENTIAL_AGENT) {
    const road = credentialRoads[Number(credentialRoad[2])];
    const { account } = (await request.json()) as { account?: string | null };
    const named = (credentialsAnswer(request).items as { reference: string; provider: string }[]).some((one) => one.reference === account && one.provider === road?.provider);

    if (road === undefined) return notFound();
    if (account !== undefined && account !== null && !named) return Response.json({ code: "unprocessable-entity", error: "account: a credential the row's owner may name", field: "account" }, { status: 422 });
    if (account !== undefined) road.account = account;

    return Response.json({ name: CREDENTIAL_AGENT, roads: credentialRoads });
  }
  if (path === "/fallback" && personAsking(request) !== null) {
    const person = personAsking(request)!;

    // A person reads no slot of the platform's, and their own logins alone.
    return Response.json({
      ...usageFallback(),
      active: null,
      accounts: ownLogins(person).map((one, at) => ({ id: one.id, name: one.name, place: at + 1, enabled: true, credentialKind: "directory", credentialPath: `/srv/claude/${one.id}`, login: "standing", loginEndsAt: null, restUntil: null, userId: Number(person) }))
    });
  }
  if (path === "/fallback" && guideAdministrator !== null && request.headers.get("owner-key") === guideAdministrator) return Response.json({ ...usageFallback(), accounts: [] });
  if (path === "/fallback") return Response.json(usageFallback());
  if (path === "/gateway-members") return Response.json(gatewayMembers());
  if (path === "/accounts") return Response.json(usageAccounts(personAsking(request)));
  if (path === "/usage") return Response.json({ groups: [] });
  if (path === "/settings" && request.method === "PATCH") {
    const body = (await request.json()) as Record<string, unknown>;

    const refused = Object.entries(body).find(([field, value]) => {
      const figure = FIGURE_SETTINGS[field];

      if (figure === undefined) return typeof value === "string" && value.startsWith("refused-");
      return value !== null && !(Number.isSafeInteger(value) && (value as number) >= figure.least);
    });

    if (refused) return Response.json({ code: "bad-request", error: `${refused[0]} is refused`, field: refused[0] }, { status: 400 });

    for (const [field, value] of Object.entries(body)) {
      agencySettings[field] = value === null && field in FIGURE_SETTINGS ? FIGURE_SETTINGS[field]!.byDefault : value;
    }
  }
  if (path === "/settings") return Response.json(agencySettings);

  if (path === "/models" && request.method === "GET") {
    const said = ownerAsked(request);
    const rows = [...models.values()];

    if (said.account !== null) return Response.json({ items: rows.filter((one) => one.ownerAccount === said.account), more: false });

    if (said.unit !== null) {
      const below = await unitSpan(said.unit, said.subtree, request);

      return Response.json({ items: rows.filter((one) => below.has(one.unit as number)), more: false });
    }

    return Response.json({ items: rows, more: false });
  }

  if (path === "/models" && request.method === "POST") {
    const body = (await request.json()) as { name?: string; model?: string; unit?: number | null; ownerAccount?: number | null };
    const asked = body.name ?? "";
    const split = asked.indexOf("::");
    const name = split === -1 ? asked : asked.slice(split + 2);
    const key = split === -1 ? `registered::${asked}` : asked;

    if (models.has(name)) return Response.json({ code: "conflict", error: "a model is already registered" }, { status: 409 });

    const made = { key, name, provider: "registered", model: body.model ?? "", cardService: null, roleFiles: false, tier: null, healthy: false, lastAnsweredAt: null, usedBy: [], unit: body.unit ?? null, ownerAccount: body.ownerAccount ?? null };

    models.set(name, made);

    return Response.json(made, { status: 201 });
  }

  // A registration changed as the agency changes it: its model and, where the body names one, its label, a label
  // another registration is shown by or named, case aside, refused 400 under `label` (the agency's
  // `docs/own-llm.md`, 「What a registration holds」). The list answers the label it keeps.
  const modelChanged = /^\/models\/([^/]+)$/.exec(path);

  if (modelChanged !== null && request.method === "PATCH") {
    const asked = decodeURIComponent(modelChanged[1]!);
    const name = asked.includes("::") ? asked.slice(asked.indexOf("::") + 2) : asked;
    const held = models.get(name);

    if (held === undefined) return notFound();

    const body = (await request.json()) as { model?: string | null; label?: string | null };
    const label = typeof body.label === "string" ? body.label : null;
    const alike = (one: Record<string, unknown>): boolean => one.name === label?.toLowerCase() || (typeof one.label === "string" && one.label.toLowerCase() === label?.toLowerCase());

    if (label !== null && [...models.values()].some((one) => one !== held && alike(one))) return Response.json({ error: "another registration reads alike", field: "label" }, { status: 400 });
    if (typeof body.model === "string" && body.model !== "") held.model = body.model;
    if (label !== null) held.label = label;

    return Response.json(held);
  }

  // A registration's one address set, as the start guide sets a local AI's.
  const addressed = /^\/models\/([^/]+)\/addresses\/([^/]+)$/.exec(path);

  if (addressed !== null && request.method === "PUT") {
    const asked = decodeURIComponent(addressed[1]!);
    const held = models.get(asked.includes("::") ? asked.slice(asked.indexOf("::") + 2) : asked);

    return held === undefined ? notFound() : Response.json(held);
  }

  const one = /^\/models\/([^/]+)$/.exec(path);

  if (one !== null) {
    const name = decodeURIComponent(one[1]!);
    const held = models.get(name);

    if (held === undefined) return notFound();

    if (request.method === "PATCH") {
      const body = (await request.json()) as { model?: string };

      models.set(name, { ...held, model: body.model ?? held.model });

      return Response.json(models.get(name));
    }

    if (request.method === "DELETE") {
      models.delete(name);

      return new Response(null, { status: 204 });
    }
  }

  if (path === "/model-catalogue" && request.method === "GET") return Response.json(catalogueView());

  if (path === "/model-catalogue" && request.method === "POST") {
    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name ?? "");

    if (body.action === "save") entries.set(name, { ...catalogueEntry(name, String(body.engine ?? "engine-a"), String(body.registration ?? "model-a")), ...body, name });
    if (body.action === "remove") entries.delete(name);
    if (body.action === "use") {
      uses.push({ id: uses.length + 1, entry: name, engine: entries.get(name)?.engine ?? "engine-a", chosenBy: "tester", startedAt: Math.floor(Date.now() / 1000), endedAt: Math.floor(Date.now() / 1000), state: "done", step: null, reason: null, log: null, logTail: [] });
    }

    return Response.json(catalogueView());
  }

  return null;
};
