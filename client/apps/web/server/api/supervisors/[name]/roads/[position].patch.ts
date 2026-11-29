// The road at a position of the supervisor's list changed (server/utils/road-routes.ts).
export default defineEventHandler((event) => roadChanged(event, "supervisor"));
