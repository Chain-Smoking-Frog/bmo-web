//! What the service asks of the agency (docs/boundary.md, 「Calls the server makes」): the registration of
//! the supply hook as the server starts, and the administrator's read of whose personal supply serves which
//! roads, the label an agent is shown by, which a fixed line names it with, the organisation unit each
//! supervisor is filed under, which a room's entry check reads, and the nodes a person reaches with the label each
//! is shown by, which a messenger account read through a node names. The agency holds the credentials
//! themselves, on the person's node and in the secret store; nothing read here is ever a key or a secret's value.

use std::collections::HashMap;

use axum::http::StatusCode;
use serde::Deserialize;
use serde_json::json;

use crate::Refusal;

/// The agency, as the service asks it.
#[async_trait::async_trait]
pub trait Agency: Send + Sync {
  /// The supply hook registered at the agency: this service's own address plus `/supply/hook`, answered under
  /// the server's own bearer token. A registration that does not land is the caller's to say and let go.
  async fn register_supply(&self, url: &str, token: &str) -> Result<(), Refusal>;

  /// The roads one person's personal supply serves, as the agency answers the server's own call naming no person.
  async fn supply_roads(&self, user: &str) -> Result<Vec<String>, Refusal>;

  /// The label a supervisor is shown by, as its row at the agency carries it: none where it carries none, no
  /// supervisor has the name, or the agency does not answer, so the caller names the agent by its key.
  async fn label(&self, _agent: &str) -> Option<String> {
    None
  }

  /// The organisation unit each supervisor filed under a unit and no account is filed under, by the supervisor's
  /// name, as the agency's supervisors carry it; none where no agency is named or it does not answer, so the
  /// caller cannot tell whether a unit leads.
  async fn supervisor_units(&self) -> Option<HashMap<String, i32>> {
    None
  }

  /// Agency's records of the nodes one account reaches, by the node service's name for each, as agency's
  /// `GET /person-nodes` answers them for the server's own call; refused where they cannot be read whole, never an
  /// empty list in their place.
  async fn person_nodes(&self, _account: &str) -> Result<Vec<PersonNode>, Refusal> {
    Err(no_agency("no node a person reaches can be read"))
  }

  /// The label each node the node service keeps is shown by, by its name; none where no agency is named or it does
  /// not answer in time, so the caller shows each node by its name.
  async fn node_labels(&self) -> Option<HashMap<String, String>> {
    None
  }
}

/// One of agency's records of a node an account reaches: the node service's name for it, whether it is the account's
/// own machine, whether the account co-owns it, a record neither being a node designated to it, and whether it is
/// the account's default node.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PersonNode {
  pub node: String,
  #[serde(default)]
  pub own: bool,
  #[serde(default)]
  pub co_owned: bool,
  #[serde(default)]
  pub default: bool,
}

/// The agency over HTTP, at its base address with its token.
pub struct AgencyClient {
  base: String,
  token: String,
  http: reqwest::Client,
}

impl AgencyClient {
  /// A client of the agency at a plain `http:` base address; any other address is refused.
  pub fn new(base: &str, token: &str) -> Result<Self, String> {
    if !base.starts_with("http://") {
      return Err(format!("the agency's address {base} is not an http: address"));
    }

    let base = base.trim_end_matches('/').to_owned();
    // The road is the base's: the agency's socket where one answers beside the port of its address on
    // this machine, the address itself everywhere else.
    Ok(Self {
      http: bmo_app_transport::apply(reqwest::Client::builder(), &base)
        .build()
        .expect("a client with no TLS always builds"),
      base,
      token: token.to_owned(),
    })
  }
}

#[derive(Deserialize)]
struct People {
  #[serde(default)]
  people: Vec<Person>,
}

#[derive(Deserialize)]
struct Person {
  user: serde_json::Value,
  #[serde(default)]
  roads: Vec<String>,
}

#[derive(Deserialize)]
struct Supervisor {
  #[serde(default)]
  label: Option<String>,
}

#[derive(Deserialize)]
struct Supervisors {
  #[serde(default)]
  items: Vec<Filed>,
}

/// A supervisor's row as far as whom it is filed under.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Filed {
  name: String,
  #[serde(default)]
  owner_account: Option<i64>,
  #[serde(default)]
  owner_unit: Option<i64>,
}

/// Agency's records of the nodes accounts reach, every account's in one page where `more` is false.
#[derive(Deserialize)]
struct PersonNodes {
  #[serde(default)]
  items: Vec<PersonNodeRow>,
  #[serde(default)]
  more: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersonNodeRow {
  owner_account: String,
  #[serde(flatten)]
  record: PersonNode,
}

#[derive(Deserialize)]
struct WorkNodes {
  #[serde(default)]
  items: Vec<WorkNode>,
}

#[derive(Deserialize)]
struct WorkNode {
  name: String,
  #[serde(default)]
  label: Option<String>,
}

fn no_agency(what: &str) -> Refusal {
  Refusal::new(
    StatusCode::SERVICE_UNAVAILABLE,
    format!("no agency is named in the settings, so {what}"),
  )
  .coded("no-agency")
}

fn unreached(call: &str, why: impl std::fmt::Display) -> Refusal {
  Refusal::new(StatusCode::BAD_GATEWAY, format!("the agency did not answer {call}: {why}"))
}

#[async_trait::async_trait]
impl Agency for AgencyClient {
  async fn register_supply(&self, url: &str, token: &str) -> Result<(), Refusal> {
    let call = "the registration of the supply hook";
    let answer = self
      .http
      .put(format!("{}/hooks/supply", self.base))
      .bearer_auth(&self.token)
      .json(&json!({ "url": url, "token": token }))
      .send()
      .await
      .map_err(|why| unreached(call, why))?;

    if answer.status().is_success() {
      Ok(())
    } else {
      Err(unreached(call, format!("it answered {}", answer.status())))
    }
  }

  async fn supply_roads(&self, user: &str) -> Result<Vec<String>, Refusal> {
    let call = "a person's personal supply roads";
    let answer = self
      .http
      .get(format!("{}/personal-supply", self.base))
      .bearer_auth(&self.token)
      .send()
      .await
      .map_err(|why| unreached(call, why))?;

    if !answer.status().is_success() {
      return Err(unreached(call, format!("it answered {}", answer.status())));
    }

    let people = answer.json::<People>().await.map_err(|why| unreached(call, why))?.people;

    // The agency answers the server's own call, which names no person, with each person by their account; the
    // roads of the asked one alone are read, and the account may stand as a number or as its decimal text.
    Ok(
      people
        .into_iter()
        .find(|person| {
          person.user.as_str() == Some(user)
            || person.user.as_i64().map(|whole| whole.to_string()).as_deref() == Some(user)
        })
        .map(|person| person.roads)
        .unwrap_or_default(),
    )
  }

  async fn label(&self, agent: &str) -> Option<String> {
    let mut address = reqwest::Url::parse(&format!("{}/supervisors", self.base)).ok()?;

    address.path_segments_mut().ok()?.push(agent);

    // A line is never held up by the agency: one that does not answer in time names the agent by its key.
    let answer = self
      .http
      .get(address)
      .bearer_auth(&self.token)
      .timeout(std::time::Duration::from_secs(3))
      .send()
      .await
      .ok()?;

    if !answer.status().is_success() {
      return None;
    }

    let label = answer.json::<Supervisor>().await.ok()?.label?;
    let label = label.trim();

    (!label.is_empty()).then(|| label.to_owned())
  }

  async fn supervisor_units(&self) -> Option<HashMap<String, i32>> {
    let answer = self
      .http
      .get(format!("{}/supervisors", self.base))
      .bearer_auth(&self.token)
      .send()
      .await
      .ok()?;

    if !answer.status().is_success() {
      return None;
    }

    let supervisors = answer.json::<Supervisors>().await.ok()?.items;

    Some(
      supervisors
        .into_iter()
        .filter(|one| one.owner_account.is_none())
        .filter_map(|one| Some((one.name, i32::try_from(one.owner_unit?).ok()?)))
        .collect(),
    )
  }

  async fn person_nodes(&self, account: &str) -> Result<Vec<PersonNode>, Refusal> {
    let call = "the nodes a person reaches";
    let answer = self
      .http
      .get(format!("{}/person-nodes", self.base))
      .bearer_auth(&self.token)
      .send()
      .await
      .map_err(|why| unreached(call, why))?;

    if !answer.status().is_success() {
      return Err(unreached(call, format!("it answered {}", answer.status())));
    }

    let records = answer.json::<PersonNodes>().await.map_err(|why| unreached(call, why))?;

    // A list that spans more pages than the one answered cannot say a node is not reached, so it is not read at all.
    if records.more {
      return Err(unreached(call, "its records span more than one page"));
    }

    Ok(
      records
        .items
        .into_iter()
        .filter(|row| row.owner_account == account)
        .map(|row| row.record)
        .collect(),
    )
  }

  async fn node_labels(&self) -> Option<HashMap<String, String>> {
    // A label only names a node, so a screen is never held up for it: one that does not come in time shows names.
    let answer = self
      .http
      .get(format!("{}/nodes", self.base))
      .bearer_auth(&self.token)
      .timeout(std::time::Duration::from_secs(3))
      .send()
      .await
      .ok()?;

    if !answer.status().is_success() {
      return None;
    }

    let nodes = answer.json::<WorkNodes>().await.ok()?.items;

    Some(
      nodes
        .into_iter()
        .filter_map(|one| {
          let label = one.label?.trim().to_owned();

          (!label.is_empty()).then_some((one.name, label))
        })
        .collect(),
    )
  }
}

/// The agency where the settings name none: nothing to register, no person's roads or nodes to read, and no
/// supervisor's unit to tell.
pub struct NoAgency;

#[async_trait::async_trait]
impl Agency for NoAgency {
  async fn register_supply(&self, _url: &str, _token: &str) -> Result<(), Refusal> {
    Ok(())
  }

  async fn supply_roads(&self, _user: &str) -> Result<Vec<String>, Refusal> {
    Err(no_agency("no personal supply can be read"))
  }
}
