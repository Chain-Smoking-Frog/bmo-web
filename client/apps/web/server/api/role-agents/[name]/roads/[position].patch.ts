// The road at a position of the agent's list changed (server/utils/road-routes.ts).
export default defineEventHandler((event) => roadChanged(event, "agent"));
