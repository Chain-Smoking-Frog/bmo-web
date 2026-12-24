//! The crate's one test harness (bmo-chat's docs/conventions.md, 「Rust builds」): each file of tests a
//! module of it, sharing the process.

mod road;
mod support;
#[path = "support/tree.rs"]
mod tree;

mod admission;
mod agents;
mod attach;
mod baseline;
mod callers;
mod chain;
mod entry;
mod invites;
mod language_pack;
mod node_installs;
mod org_memory;
mod organisation;
mod pairings;
mod people;
mod platform_mode;
mod profiles;
mod relations;
mod removal;
// The checks that span the repository, which stand in the root's tests/ (docs/checks.md); the root is a
// workspace and holds no package, so this crate runs them.
#[path = "../../tests/deploy_steps.rs"]
mod deploy_steps;
#[path = "../../tests/repository.rs"]
mod repository;
mod roster;
mod routes;
mod secret_kinds;
mod secrets;
mod sections;
mod security;
mod supply;
mod tree_edits;
mod units;
mod verbs;
mod words;
