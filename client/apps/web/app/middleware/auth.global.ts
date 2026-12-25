import { MEMBER_HOME, MEMBER_LAYOUT, isAdministrator } from "~/domain/access";
import { adminLanding, agentsLanding } from "~/domain/organization";
import { GUIDE_PATH, guideOpens, guideOpensState } from "~/domain/guide";
import { openScreen, screenAt, screenOpened, sharePath, useConsoleScreens, useScreensReader } from "~/domain/console-screens";
import { standUnavailable, unavailableRoute } from "~/domain/screen-unavailable";
import { NO_SIGN_IN_PAGES, asksOtherAccount, loginRoute, returnPath } from "~/domain/login-end";
import { settingsKept } from "~/domain/settings-dialog";
import { ensureSectionAccess } from "~/domain/section-access";
import { featureLeftOut, featuredScreens, screensWithBundles } from "~/domain/screens";
import { useConsoleFeatures } from "~/domain/console-features";
import { homeFor, inConsoleSections, screenMayRead, statedSections } from "#shared/sections";

// Nothing but the login page is readable without a session; the API refuses on its own side. The
// login screen carries the address asked for, so the next login returns there, and says the login
// ended where a page drawn on the server found its session gone (docs/web.md, 「Access」).
export default defineNuxtRouteMiddleware(async (to) => {
  // The old administrator screen is the merged screen's platform node now: every address under it lands there with
  // the tab its key held, before any page draws (docs/web.md, 「System and organisation」).
  if (to.path === "/admin") return navigateTo(adminLanding(to.query), { replace: true });

  // The agent sections stand on the organisation screen as tabs of the nodes they reach; the `/agents` address
  // lands on its tab at the platform's node, and an agent's own page stands where it stands
  // (docs/web.md, 「System and organisation」, 「Agent screen」).
  if (to.path === "/agents") return navigateTo(agentsLanding(to.query), { replace: true });

  const screens = useConsoleScreens().value;
  // The screen a unit brings that the address stands under, among those the reader may open; its bundle is loaded
  // the first time the address is opened, and the address asked again so it finds the bundle's route (docs/web.md,
  // 「Screens a unit brings」).
  const screen = screenAt(screens, to.path);

  if (import.meta.client && screen !== null && !screenOpened(screen)) {
    const router = useRouter();
    // A step through the history, and a page's first load, stand at the address already, so asking it again takes
    // that entry's place; a navigation on its way elsewhere keeps the page it leaves.
    const replace = router.options.history.location === to.fullPath;
    const reader = useScreensReader();
    const loaded = await openScreen(router, screen, () => reader(to.path)).then(() => true, () => false);

    if (loaded) return navigateTo(to.fullPath, { replace });

    // A module that would not load leaves the console's own page at the address, never nothing.
    if (!router.hasRoute(unavailableRoute(screen))) {
      standUnavailable(router, screen);

      return navigateTo(to.fullPath, { replace });
    }
  }

  // A share link is the one road with no session behind it. Each bundle's share page stands below its
  // own screen path, and the page reaches what it opens by the token in the address alone; the relay
  // lets that one read through without a session.
  if (sharePath(screens, to.path)) return;

  // An invitation's link is opened by a person who has no account yet.
  if (to.path.startsWith("/join/")) return;

  // The pages of a forgotten password and of an email's link stand with no sign-in (docs/web.md, 「Pages with no
  // sign-in」).
  if (NO_SIGN_IN_PAGES.includes(to.path)) return;

  const { loggedIn, session } = useUserSession();

  // A login page asked for another account stands for a reader signed in, which it signs out itself.
  if (to.path === "/login") {
    return loggedIn.value && !asksOtherAccount(to.query) ? navigateTo(returnPath(to.query.to)) : undefined;
  }

  if (!loggedIn.value) return navigateTo(loginRoute(to.fullPath, import.meta.server && useRequestEvent()?.context.sessionEnded === true));

  // A page every signed-in login opens as it stands, the start page among them: no section is asked and no shell is
  // put around it.
  if (to.meta.everyLogin === true) return;

  // A screen the deployment's features leave out opens to nobody; its address goes to the console's front door
  // (docs/web.md, 「The console's features」).
  const features = useConsoleFeatures().value;

  if (featureLeftOut(features, to.path, isAdministrator(session.value))) return navigateTo({ path: "/", query: settingsKept(to.query) });

  // The start guide opens by itself (docs/web.md, 「The start guide」): a member whose runs only their own supply can
  // carry, holding none that is on, is held to it until one is; the administrator with no working platform source is
  // led to it once a session.
  if (to.path !== GUIDE_PATH && (await guideOpens())) {
    if (isAdministrator(session.value)) guideOpensState().value = false;

    return navigateTo(GUIDE_PATH);
  }

  if (isAdministrator(session.value)) return;

  // A member opens only the sections their permission opens, each in the member's own shell; any other
  // address would open onto routes that answer them as absent (docs/web.md, 「Access」). The account service
  // holds the permission; a console that cannot read it falls back to the screens a member has always had.
  const access = await ensureSectionAccess().catch(() => null);

  // A person's own BMO's page opens to them whatever sections they hold (docs/web.md, 「Access」).
  if (await ownAgentPage(to.path)) {
    setPageLayout(MEMBER_LAYOUT);

    return;
  }

  if (access !== null) {
    // A console page opens on its section's read, a page under no section where it says a member may, and a unit's
    // screen where its manifest opens it to them.
    const stated = statedSections(screens);
    const page = inConsoleSections(to.path, stated) ? to.matched.length > 0 : to.meta.member === true;
    const opens = screenMayRead(access, to.path, stated) && (page || screen !== null);
    const home = homeFor(access, screensWithBundles(screens, featuredScreens(features)).map((one) => one.to), stated);

    // The way to the first screen they may open never leads back to the address refused, which stands instead; a
  // settings section the address asked for opens there.
    if (!opens && home !== to.path) return navigateTo({ path: home, query: settingsKept(to.query) });

    setPageLayout(MEMBER_LAYOUT);

    return;
  }

  // A member opens only the screens that say a member may, and the screens units bring whose manifest opens to
  // them, each in the member's own shell; any other address would open onto routes that answer them as absent
  // (docs/web.md, 「Access」).
  if (to.meta.member !== true && screen === null) return navigateTo({ path: MEMBER_HOME, query: settingsKept(to.query) });

  setPageLayout(MEMBER_LAYOUT);
});

// Whether a path is the page of one of the reader's own supervisors, as the console's server answers them.
async function ownAgentPage(path: string): Promise<boolean> {
  const name = /^\/agents\/([^/]+)$/.exec(path)?.[1];

  if (name === undefined) return false;

  const own = await $fetch<string[]>("/api/me/agents").catch(() => [] as string[]);

  return own.includes(decodeURIComponent(name));
}
