// The shapes the console's server and its screens share. A shape another unit answers with is written here
// as that unit's document states it, since the console reads every unit over HTTP and imports none of their
// code (docs/boundary.md, 「Calls the console makes」). Each screen's group adds the shapes it reads.

export * from "./agent-shapes";
export * from "./console-shapes";
export * from "./database-shapes";
export * from "./deploy-shapes";
export * from "./document-shapes";
export * from "./live-shapes";
export * from "./room-shapes";
export * from "./todo-shapes";
export * from "./usage-shapes";
