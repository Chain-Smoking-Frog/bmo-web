//! The account service (docs/accounts.md): sumida's users, sessions, API keys and permission layers with
//! the deployment's rules beside sumida's, and the routes the console and the other units ask it on
//! (docs/boundary.md). It stands on its own database and holds the decisions; what a screen or a room does
//! with an answer is its caller's.

pub mod acting;
pub mod admission;
pub mod agency;
pub mod agents;
pub mod attachments;
pub mod attributes;
// The supply domain: what the service answers of who pays, both to the agency and to the console.
pub mod callers;
pub mod catalogue;
pub mod chain;
pub mod data_move;
pub mod designed;
pub mod desktop_machines;
pub mod entry;
pub mod history;
pub mod ids;
pub mod import;
pub mod invites;
pub mod issued;
pub mod keyed;
pub mod lang;
pub mod lent_pictures;
pub mod lines;
pub mod link_grants;
pub mod machine_shares;
pub mod machines;
pub mod marks;
pub mod messengers;
pub mod migration;
pub mod node_installs;
pub mod node_probe;
pub mod node_services;
pub mod nodes;
pub mod org_memory;
pub mod owners;
pub mod pairings;
pub mod people;
pub mod phones;
pub mod pictures;
pub mod platform_mode;
pub mod posts;
pub mod profiles;
pub mod readers;
pub mod receiver;
pub mod relations;
pub mod removal;
pub mod room_moves;
pub mod roster;
pub mod routes;
pub mod rules;
pub mod secret_kinds;
pub mod secrets;
pub mod sections;
pub mod security;
pub mod settings;
pub mod store;
pub mod subtree;
pub mod supply;
pub mod tree_edits;
pub mod unit_pictures;
pub mod units;
pub mod user_pictures;
pub mod users;
pub mod verbs;
pub mod watching;
pub mod wording;
pub mod words;

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use sea_orm::{ConnectionTrait, DatabaseConnection, QueryResult, Value};
use sumida::api::SumidaState;
use sumida::error::SumidaApiError;

use crate::receiver::Receiver;
use crate::settings::Names;

/// The version this build answers with: the set's, which the testbed hands the build as `BMO_VERSION`, else
/// the manifest's placeholder (bmo-chat's `docs/conventions.md`, 「Versions」).
pub const VERSION: &str = match option_env!("BMO_VERSION") {
  Some(version) => version,
  None => env!("CARGO_PKG_VERSION"),
};

/// The unit name the service declares what it owns under: the setting kinds it keeps on the delegation chain.
pub const UNIT: &str = "web";

/// What every handler stands on: the service's database, where sumida's tables stand beside the service's
/// own, the receiver a room's leaders are asked of, the names the pack's lines are filled with, and whether
/// the model has been seen in force, which once seen stays.
#[derive(Clone)]
pub struct Service {
  pub db: DatabaseConnection,
  pub receiver: Arc<dyn Receiver>,
  pub names: Arc<Names>,
  pub seen_in_force: Arc<AtomicBool>,
  /// The rooms the console reported open, which the receiver reads as it starts.
  pub watching: Arc<Mutex<watching::Watching>>,
  /// bmo-secret, the secret store, none where the settings name none (docs/accounts.md, 「The secret store」).
  pub secrets: Option<Arc<secrets::SecretService>>,
  /// The jake hub invited machines attach to, none where the settings name none.
  pub nodes: Option<Arc<nodes::Nodes>>,
  /// The desktop pairings standing now, held in memory alone.
  pub pairings: Arc<pairings::Pairings>,
  /// The agency the supply hook is registered at and whose personal supply an administrator reads, one that
  /// refuses every read where the settings name none (docs/accounts.md, 「Supply」).
  pub agency: Arc<dyn agency::Agency>,
  /// What a person's node is asked of whether it holds a chat service's app; nothing where no node service is named.
  pub node_probe: Arc<dyn node_probe::NodeProbe>,
  /// The owner's time zone, which a fixed line naming a moment tells it in; UTC until it is set.
  pub zone: chrono_tz::Tz,
  /// bmo-mail, which the platform's own mail goes through; one that sends nothing where the settings name none.
  pub mail: Arc<dyn security::mail::MailService>,
  /// The second factor's tickets standing, held in memory alone.
  pub tickets: Arc<security::sign_in::Tickets>,
  /// The keys the units call under, read from the data root's `env/identity` (docs/accounts.md, 「Where it answers」).
  pub identities: Arc<callers::Identities>,
  /// What holds the followers of the owner records (docs/accounts.md, 「What attaches」).
  pub owners: Arc<owners::Feed>,
}

impl Service {
  /// The same service reaching the secret store at `secrets`: whose space is whose stays this service's judgement,
  /// and the store is asked under the keys this service hands it.
  pub fn calling_secrets(mut self, secrets: secrets::SecretService) -> Self {
    self.secrets = Some(Arc::new(secrets));
    self
  }

  /// The same service asking `nodes` which machines are attached.
  pub fn with_nodes(mut self, nodes: nodes::Nodes) -> Self {
    self.nodes = Some(Arc::new(nodes));
    self
  }

  /// The same service reading its pairings' time from `clock`.
  pub fn pairing_by(mut self, clock: pairings::Clock) -> Self {
    self.pairings = Arc::new(pairings::Pairings::new(clock));
    self
  }

  /// The same service reaching the agency at `agency`: its own hook registration and an administrator's
  /// read of whose personal supply serves which roads.
  pub fn calling_agency(mut self, agency: Arc<dyn agency::Agency>) -> Self {
    self.agency = agency;
    self
  }

  /// The same service asking `probe` whether a person's node holds a chat service's app.
  pub fn probing_nodes(mut self, probe: Arc<dyn node_probe::NodeProbe>) -> Self {
    self.node_probe = probe;
    self
  }

  /// The same service sending the platform's own mail through `mail`.
  pub fn sending_mail(mut self, mail: Arc<dyn security::mail::MailService>) -> Self {
    self.mail = mail;
    self
  }

  /// The same service holding a follower's ask at most `hold`.
  pub fn holding_owners(mut self, hold: std::time::Duration) -> Self {
    self.owners = Arc::new(owners::Feed::holding(hold));
    self
  }

  /// The same service reading the units' keys from `folder`.
  pub fn reading_identities(mut self, folder: std::path::PathBuf) -> Self {
    self.identities = Arc::new(callers::Identities::in_folder(folder));
    self
  }
}

impl SumidaState for Service {
  fn db(&self) -> &DatabaseConnection {
    &self.db
  }
}

/// A refusal: its status, a stable kebab-case code a caller decides on, and an English sentence naming why
/// (docs/boundary.md, 「Wire conventions」).
#[derive(Debug, thiserror::Error)]
#[error("{detail}")]
pub struct Refusal {
  pub status: StatusCode,
  pub code: &'static str,
  pub detail: String,
}

/// The code a status is refused with where nothing names a closer one.
fn code_of(status: StatusCode) -> &'static str {
  match status {
    StatusCode::BAD_REQUEST => "bad-request",
    StatusCode::UNAUTHORIZED => "unauthorized",
    StatusCode::FORBIDDEN => "forbidden",
    StatusCode::NOT_FOUND => "not-found",
    StatusCode::CONFLICT => "conflict",
    StatusCode::BAD_GATEWAY => "upstream-failed",
    StatusCode::SERVICE_UNAVAILABLE => "not-ready",
    _ => "failed",
  }
}

impl Refusal {
  pub fn new(status: StatusCode, detail: impl Into<String>) -> Self {
    Self {
      status,
      code: code_of(status),
      detail: detail.into(),
    }
  }

  /// The same refusal under a closer code.
  pub fn coded(mut self, code: &'static str) -> Self {
    self.code = code;
    self
  }

  pub fn bad(detail: impl Into<String>) -> Self {
    Self::new(StatusCode::BAD_REQUEST, detail)
  }

  pub fn forbidden(detail: impl Into<String>) -> Self {
    Self::new(StatusCode::FORBIDDEN, detail)
  }

  pub fn absent(detail: impl Into<String>) -> Self {
    Self::new(StatusCode::NOT_FOUND, detail)
  }
}

impl From<sea_orm::DbErr> for Refusal {
  fn from(error: sea_orm::DbErr) -> Self {
    Self::new(StatusCode::INTERNAL_SERVER_ERROR, format!("the service's database: {error}"))
      .coded("database")
  }
}

impl From<sumida::api::authz::AuthzError> for Refusal {
  fn from(error: sumida::api::authz::AuthzError) -> Self {
    Self::new(StatusCode::INTERNAL_SERVER_ERROR, format!("the rules: {error}"))
  }
}

impl From<sumida::error::SumidaError> for Refusal {
  fn from(error: sumida::error::SumidaError) -> Self {
    let status = error.status_code();

    Self::new(status, error.to_string())
  }
}

impl IntoResponse for Refusal {
  fn into_response(self) -> Response {
    let body = bmo_web_client::WireError {
      code: self.code.to_owned(),
      error: self.detail,
    };

    (self.status, Json(body)).into_response()
  }
}

/// The one row a statement answers, or none.
pub async fn one<C: ConnectionTrait>(
  db: &C,
  sql: &str,
  values: Vec<Value>,
) -> Result<Option<QueryResult>, Refusal> {
  Ok(store::one(db, sql, values).await?)
}

/// Every row a statement answers.
pub async fn all<C: ConnectionTrait>(
  db: &C,
  sql: &str,
  values: Vec<Value>,
) -> Result<Vec<QueryResult>, Refusal> {
  Ok(store::all(db, sql, values).await?)
}

/// A statement run for what it writes.
pub async fn run<C: ConnectionTrait>(db: &C, sql: &str, values: Vec<Value>) -> Result<u64, Refusal> {
  Ok(store::run(db, sql, values).await?)
}

/// Now, in the epoch milliseconds the service's own columns keep.
pub fn now_ms() -> i64 {
  chrono::Utc::now().timestamp_millis()
}
