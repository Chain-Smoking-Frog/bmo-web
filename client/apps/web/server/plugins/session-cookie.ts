import { cookieSecure } from "../utils/session-life";

// The session layer's cookie marked secure only where the console is served over https (docs/web.md, 「A login stands
// for one of two spans」), set once as the server starts, before any request writes a session.
export default defineNitroPlugin(() => {
  const config = useRuntimeConfig() as { session?: { cookie?: Record<string, unknown> }; public: { consoleAddress?: string } };
  const session = config.session ?? {};

  session.cookie = { ...session.cookie, secure: cookieSecure(config.public.consoleAddress ?? "") };
  config.session = session;
});
