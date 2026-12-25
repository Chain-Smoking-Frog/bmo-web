//! The machines invited accounts run on (docs/accounts.md, 「Invitations and a person's machine」): the hub
//! asked which agents are attached, and a machine's credential made for its name alone.

use std::sync::Arc;

use hmac::{Hmac, Mac};

use bmo_web_client::{MachineKind, MachineRevoked};

use crate::Refusal;
use crate::settings::Hub;

/// The version the desktop app's built-in agent announces in its hello begins with this (the agent's `docs/desktop.md`,
/// 「Pairing」); every other agent is one installed apart.
const DESKTOP_VERSION: &str = "desktop-";

/// An agent the hub holds now: its name, and the version it announced in its hello.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttachedAgent {
  pub name: String,
  pub version: String,
}

impl AttachedAgent {
  /// How the agent is connected, read from the version it announced.
  pub fn kind(&self) -> MachineKind {
    if self.version.starts_with(DESKTOP_VERSION) {
      MachineKind::Desktop
    } else {
      MachineKind::Installed
    }
  }
}

/// The hub as the service asks it.
#[async_trait::async_trait]
pub trait NodeHub: Send + Sync {
  /// The agents attached now.
  async fn attached(&self) -> Result<Vec<AttachedAgent>, Refusal>;

  /// A machine name revoked: the machine attached under it sent a leave, and every later hello under it answered
  /// with one (the hub's control, `POST /revoke`).
  async fn revoke(&self, agent: &str) -> Result<MachineRevoked, Refusal>;
}

/// The agent of a name among those attached, where the hub holds one.
pub fn attached_named<'a>(agents: &'a [AttachedAgent], name: &str) -> Option<&'a AttachedAgent> {
  agents.iter().find(|agent| agent.name == name)
}

/// The hub's loopback control API.
pub struct HubClient {
  http: reqwest::Client,
  control: String,
  token: String,
}

#[async_trait::async_trait]
impl NodeHub for HubClient {
  async fn attached(&self) -> Result<Vec<AttachedAgent>, Refusal> {
    let answer: serde_json::Value = self
      .http
      .get(format!("{}/status", self.control.trim_end_matches('/')))
      .bearer_auth(&self.token)
      .send()
      .await
      .and_then(reqwest::Response::error_for_status)
      .map_err(|why| {
        Refusal::new(axum::http::StatusCode::BAD_GATEWAY, format!("the hub: {why}"))
          .coded("upstream-failed")
      })?
      .json()
      .await
      .map_err(|why| {
        Refusal::new(axum::http::StatusCode::BAD_GATEWAY, format!("the hub's status: {why}"))
          .coded("upstream-failed")
      })?;

    Ok(
      answer["agents"]
        .as_array()
        .map(|agents| {
          agents
            .iter()
            .filter_map(|agent| {
              Some(AttachedAgent {
                name: agent["name"].as_str()?.to_owned(),
                version: agent["agentVersion"].as_str().unwrap_or_default().to_owned(),
              })
            })
            .collect()
        })
        .unwrap_or_default(),
    )
  }

  async fn revoke(&self, agent: &str) -> Result<MachineRevoked, Refusal> {
    let failed = |why: String| {
      Refusal::new(axum::http::StatusCode::BAD_GATEWAY, format!("the hub's revoke: {why}"))
        .coded("upstream-failed")
    };
    let answer: serde_json::Value = self
      .http
      .post(format!("{}/revoke", self.control.trim_end_matches('/')))
      .query(&[("agent", agent)])
      .bearer_auth(&self.token)
      .send()
      .await
      .and_then(reqwest::Response::error_for_status)
      .map_err(|why| failed(why.to_string()))?
      .json()
      .await
      .map_err(|why| failed(why.to_string()))?;

    if answer["ok"] != serde_json::Value::Bool(true) {
      return Err(failed(format!("it answered {answer}")));
    }

    let agent = answer["agent"]
      .as_str()
      .ok_or_else(|| failed(format!("it answered no `agent`: {answer}")))?;
    let left = answer["left"]
      .as_bool()
      .ok_or_else(|| failed(format!("it answered no `left`: {answer}")))?;

    Ok(MachineRevoked {
      agent: agent.to_owned(),
      left,
    })
  }
}

/// What the service holds of the hub: how to ask it, and what an invited machine is told.
pub struct Nodes {
  pub hub: Arc<dyn NodeHub>,
  pub hub_url: String,
  pub install_base: String,
  pub agent_key: String,
  /// The ports the installs name for the agent to let the hub stream to, none leaving the agent's own default.
  pub stream_ports: Vec<u16>,
}

impl Nodes {
  /// The hub the settings name, where they name all of it.
  pub fn from_settings(hub: &Hub) -> Option<Self> {
    let filled = |value: &Option<String>| {
      value.as_deref().map(str::trim).filter(|value| !value.is_empty()).map(str::to_owned)
    };

    Some(Self {
      hub: Arc::new(HubClient {
        http: reqwest::Client::builder().no_proxy().build().ok()?,
        control: filled(&hub.control)?,
        token: filled(&hub.control_token)?,
      }),
      hub_url: filled(&hub.hub_url)?,
      install_base: filled(&hub.install_base)?.trim_end_matches('/').to_owned(),
      agent_key: filled(&hub.agent_key)?,
      stream_ports: hub.stream_ports.clone(),
    })
  }

  /// A machine's credential: its name, a dot, and the lowercase hex of HMAC-SHA256 over the name keyed by the
  /// hub's agent key, as the hub verifies it.
  pub fn credential(&self, agent: &str) -> String {
    let mut mac = Hmac::<sha2::Sha256>::new_from_slice(self.agent_key.as_bytes())
      .expect("HMAC takes a key of any length");

    mac.update(agent.as_bytes());

    let hex: String = mac.finalize().into_bytes().iter().map(|byte| format!("{byte:02x}")).collect();

    format!("{agent}.{hex}")
  }
}

/// The machine name an account is bound to.
pub fn agent_of(user: i32) -> String {
  format!("u{user}")
}

impl Nodes {
  /// The one-line installs of a machine, Linux or WSL and Windows, each naming the hub, the credential and the name,
  /// and the ports the agent lets the hub stream to where the settings name them.
  pub fn installs(&self, agent: &str) -> (String, String) {
    let credential = self.credential(agent);
    let base = &self.install_base;
    let hub = &self.hub_url;
    let ports = self.stream_ports.iter().map(u16::to_string).collect::<Vec<_>>().join(",");
    let (linux_ports, windows_ports) = if ports.is_empty() {
      (String::new(), String::new())
    } else {
      (format!(" --stream-ports '{ports}'"), format!(" -StreamPorts '{ports}'"))
    };

    (
      format!(
        "curl -fsSL {base}/install.sh | bash -s -- --hub-url '{hub}' --secret '{credential}' --agent-name '{agent}'{linux_ports}"
      ),
      format!(
        "powershell -c \"& ([scriptblock]::Create((irm {base}/install.ps1))) -HubUrl '{hub}' -Secret '{credential}' -AgentName '{agent}'{windows_ports}\""
      ),
    )
  }
}

/// A text written as one single-quoted word of a POSIX shell.
fn shell_word(text: &str) -> String {
  format!("'{}'", text.replace('\'', r"'\''"))
}

/// A text written as one single-quoted string of PowerShell.
fn powershell_word(text: &str) -> String {
  format!("'{}'", text.replace('\'', "''"))
}

impl Nodes {
  /// The script a node install's Linux or WSL line fetches from the console (docs/accounts.md, 「A node added by an
  /// install code」): the deployment's own agent install, handed the hub, the machine's credential and its name, and
  /// the ports the settings name, as the invitation's line hands them.
  pub fn linux_script(&self, agent: &str) -> String {
    let ports = self.stream_ports.iter().map(u16::to_string).collect::<Vec<_>>().join(",");
    let ports = if ports.is_empty() {
      String::new()
    } else {
      format!(" --stream-ports {}", shell_word(&ports))
    };

    format!(
      "#!/usr/bin/env bash\n# Installs this machine's agent as the node {agent}.\nset -eu\ncurl -fsSL {} | bash -s -- \
       --hub-url {} --secret {} --agent-name {}{ports}\n",
      shell_word(&format!("{}/install.sh", self.install_base)),
      shell_word(&self.hub_url),
      shell_word(&self.credential(agent)),
      shell_word(agent),
    )
  }

  /// The script a node install's Windows line fetches from the console, the same as `linux_script` for PowerShell.
  pub fn windows_script(&self, agent: &str) -> String {
    let ports = self.stream_ports.iter().map(u16::to_string).collect::<Vec<_>>().join(",");
    let ports = if ports.is_empty() {
      String::new()
    } else {
      format!(" -StreamPorts {}", powershell_word(&ports))
    };

    format!(
      "# Installs this machine's agent as the node {agent}.\n& ([scriptblock]::Create((irm {}))) -HubUrl {} \
       -Secret {} -AgentName {}{ports}\n",
      powershell_word(&format!("{}/install.ps1", self.install_base)),
      powershell_word(&self.hub_url),
      powershell_word(&self.credential(agent)),
      powershell_word(agent),
    )
  }
}

/// The one-line installs of a node install: each fetches its script from the console's public address by the
/// install's code and runs it, so the line carries the code and no credential.
pub fn code_installs(console: &str, code: &str) -> (String, String) {
  let base = format!("{}/api/node-installs/{code}", console.trim_end_matches('/'));

  (
    format!("curl -fsSL {} | bash", shell_word(&format!("{base}/install.sh"))),
    format!("powershell -c \"irm {} | iex\"", powershell_word(&format!("{base}/install.ps1"))),
  )
}
