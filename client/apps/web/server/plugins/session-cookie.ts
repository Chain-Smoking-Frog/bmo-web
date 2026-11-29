import { cookieSecure } from "../utils/session-life";

// The session layer's cookie marked secure only for a request served over https (docs/web.md, 「A login stands for one
// of two spans」). The shared runtime config is read-only, so each request's own copy of it, the one the session layer
// reads, is set as the request comes in.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook("request", (event) => {
    const config = useRuntimeConfig(event) as { session?: { cookie?: Record<string, unknown> } };

    if (config.session === undefined) return;
    config.session.cookie = { ...config.session.cookie, secure: cookieSecure(getRequestURL(event, { xForwardedProto: true }).origin) };
  });
});
