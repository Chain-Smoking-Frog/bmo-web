//! The node install line a supervisor hands its owner (docs/verbs.md, 「The node install line」): one call asks the
//! account service for a node install in the name of the account the session's record names, and answers the
//! Linux and Windows lines that install a Jake node attaching as that account's. The lines carry the install's code
//! alone, so they may be shown in a room; the machine's credential stays on the server.

use reqwest::Method;
use serde_json::{Value, json};

use super::{Refused, VerbsEnv, Web};

/// The entry's name, under the `bmo` namespace.
pub const ENTRY: &str = "node_install_command";
/// The capability the entry asks: a supervisor's room tools.
pub const CAPABILITY: &str = "room.tools";

/// The account a session's record names, where it names one the account service could hold: a decimal user id.
fn account_of(owner: Option<&str>) -> Result<String, Refused> {
  let owner = owner.map(str::trim).unwrap_or_default();

  if owner.is_empty() || !owner.chars().all(|c| c.is_ascii_digit()) {
    return Err(Refused(
      "This session stands for no person's account, so no node can be installed as theirs. A person asks their own \
       supervisor for the line, or presses Add node in the console's settings, under the machine section."
        .into(),
    ));
  }

  Ok(owner.to_owned())
}

/// The text the supervisor relays: both lines, how long they stay open and what follows once one runs.
pub fn said(install: &Value) -> String {
  let line = |key: &str| install["install"][key].as_str().unwrap_or_default().to_owned();

  format!(
    "Install line for a Jake node of this session's owner (machine name {agent}). It works once, for one PC, and \
     stays open for 24 hours. It carries no secret, so it may be shown in the room as it stands. Hand the person \
     both lines as code blocks, in their language, and say which to run where.\n\n\
     Linux or WSL (bash):\n{linux}\n\n\
     Windows (PowerShell or the command prompt):\n{windows}\n\n\
     Once the line has run, the PC attaches to the hub as the person's node and the console sets it as theirs on \
     its own; no registration, link or secret is asked of them. A line run after it closed says so; ask again for \
     a fresh one.",
    agent = install["agent"].as_str().unwrap_or_default(),
    linux = line("linux"),
    windows = line("windows"),
  )
}

/// One node install made for the account `owner` names, through the service and console `env` names.
pub async fn install(env: &VerbsEnv, owner: Option<&str>) -> Result<Value, Refused> {
  let account = account_of(owner)?;
  let console = env.console.as_deref().ok_or_else(|| {
    Refused(
      "The console's public address is not set for the account service's verbs, so no install line can name where \
       to fetch its script; the web console's deployment writes it from NUXT_PUBLIC_CONSOLE_ADDRESS. Meanwhile the \
       person presses Add node in the console's settings, under the machine section."
        .into(),
    )
  })?;
  let web = Web::as_owner(&env.address, &env.token, &account).keyed(env.agency_key.clone());

  web
    .call(
      Method::POST,
      &format!("/users/{account}/node-installs"),
      Some(json!({ "console": console })),
    )
    .await
}
