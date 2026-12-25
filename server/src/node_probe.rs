//! Whether a person's node holds what a chat service reads their account through there (docs/accounts.md, 「A
//! person's messenger accounts」), asked as a run on that node of whatever fills the machines' slot: the probe
//! command the chat service declares, exiting 0 where the node holds it and 1 where it does not. With nothing in the
//! slot nothing is known, and nothing is refused for it.

use std::time::Duration;

use bmo_web_client::ChatNodeProbe;
use sea_orm::DatabaseConnection;
use serde_json::json;

/// A person's node, as the account service asks after it.
#[async_trait::async_trait]
pub trait NodeProbe: Send + Sync {
  /// Whether `node` holds what `probe` asks of it, for the person `account`: true or false where the probe ran,
  /// none where it could not be asked.
  async fn holds(&self, node: &str, account: i32, probe: &ChatNodeProbe) -> Option<bool>;
}

/// Nothing to ask: nothing is known of any node.
pub struct NoProbe;

#[async_trait::async_trait]
impl NodeProbe for NoProbe {
  async fn holds(&self, _node: &str, _account: i32, _probe: &ChatNodeProbe) -> Option<bool> {
    None
  }
}

/// The slot the service that runs commands on a person's node fills.
pub const SLOT: &str = "agency/machines";

/// Whatever fills the machines' slot as each question is asked, asked under the service's own key; nothing is known
/// where the slot is empty or no key is held.
pub struct SlotProbe {
  db: DatabaseConnection,
  key: Option<String>,
}

impl SlotProbe {
  pub fn new(db: DatabaseConnection, key: Option<String>) -> Self {
    Self { db, key }
  }
}

#[async_trait::async_trait]
impl NodeProbe for SlotProbe {
  async fn holds(&self, node: &str, account: i32, probe: &ChatNodeProbe) -> Option<bool> {
    let (shell, command) = match (&probe.powershell, &probe.linux) {
      (Some(command), _) => ("powershell", command),
      (None, Some(command)) => ("linux", command),
      (None, None) => return None,
    };
    let key = self.key.as_deref()?;
    let base = crate::attachments::filling(&self.db, SLOT).await.ok()??;
    // The road is the base's: the machine's socket where one answers beside its port here.
    let http = bmo_app_transport::apply(reqwest::Client::builder().timeout(Duration::from_secs(60)), &base)
      .build()
      .ok()?;
    let answer = http
      .post(format!("{base}/nodes/{node}/runs"))
      .bearer_auth(key)
      .json(&json!({ "account": account.to_string(), "command": command, "shell": shell }))
      .send()
      .await
      .ok()?;

    if !answer.status().is_success() {
      return None;
    }

    let ran: serde_json::Value = answer.json().await.ok()?;

    // 0 holds it and 1 lacks it; any other end, a shell the node takes no command in among them, tells nothing.
    match ran["exitCode"].as_i64() {
      Some(0) => Some(true),
      Some(1) => Some(false),
      _ => None,
    }
  }
}
