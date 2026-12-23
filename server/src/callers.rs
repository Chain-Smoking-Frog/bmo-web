//! The units that call the service under a key of their own (docs/accounts.md, 「Where it answers」): the key a unit
//! keeps in the data root's `env/identity/<namespace>.token` makes it `service:<namespace>`. A call that names no key
//! stands as before, on the server's bearer token alone; one that names a key the service does not know is refused.
//! A unit asks what a caller may do by the key it was handed (`POST /callers/check`), alone or acting for a person.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use axum::Json;
use axum::Router;
use axum::extract::State;
use axum::routing::post;
use bmo_web_client::{CallerAnswer, CallerCheck, Relation};
use sha2::{Digest, Sha256};

use crate::relations::{Asked, Object, Subject, asked, holds, named, subject_in};
use crate::routes::{Answer, Body};
use crate::{Refusal, Service};

/// Where a data root keeps the keys, one `<namespace>.token` file for each unit.
pub const FOLDER: &str = "env/identity";
/// What a key's file name ends with.
const SUFFIX: &str = ".token";

/// The unit a call's key names, none for a call that names no key. A request carries it as an extension.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Caller(pub Option<String>);

/// The keys of the units, read from a folder: each as its hash, so no key is held as written.
#[derive(Debug)]
pub struct Identities {
  folder: PathBuf,
  held: Mutex<HashMap<[u8; 32], String>>,
}

fn hashed(key: &str) -> [u8; 32] {
  Sha256::digest(key.as_bytes()).into()
}

impl Identities {
  /// The keys the folder holds now. A folder that cannot be read holds none.
  pub fn in_folder(folder: PathBuf) -> Self {
    let held = Mutex::new(read(&folder));

    Self { folder, held }
  }

  /// The unit a key belongs to. A key not known is looked for again among the folder's files, since a unit's key
  /// is made after the service starts.
  pub fn caller(&self, key: &str) -> Option<String> {
    let hash = hashed(key);

    if let Some(found) = self.table().get(&hash) {
      return Some(found.clone());
    }

    let now = read(&self.folder);
    let found = now.get(&hash).cloned();
    *self.table() = now;

    found
  }

  fn table(&self) -> std::sync::MutexGuard<'_, HashMap<[u8; 32], String>> {
    self.held.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
  }
}

/// Every key the folder's files hold, by hash: a file `<namespace>.token` whose namespace is named as an object's
/// service is, and whose content is not empty.
fn read(folder: &std::path::Path) -> HashMap<[u8; 32], String> {
  let Ok(entries) = std::fs::read_dir(folder) else {
    return HashMap::new();
  };

  entries
    .filter_map(Result::ok)
    .filter_map(|entry| {
      let name = entry.file_name().into_string().ok()?;
      // `common` names the slots services share, so no key is one service's under it.
      let namespace = name
        .strip_suffix(SUFFIX)
        .filter(|namespace| named(namespace) && *namespace != "common")?;
      let key = std::fs::read_to_string(entry.path()).ok()?;
      let key = key.trim();

      (!key.is_empty()).then(|| (hashed(key), namespace.to_owned()))
    })
    .collect()
}

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new().route("/callers/check", post(check_route))
}

/// The relation `service:<caller>` asks for, as the relation read off the wire.
fn as_service(caller: &str, ask: &CallerCheck) -> Relation {
  Relation {
    subject: format!("service:{caller}"),
    relation: ask.relation.clone(),
    object: ask.object.clone(),
    expires_at: None,
  }
}

/// Whether the caller holds a relation, alone or acting for a person. Acting for one asks two things, both of which
/// must hold: the caller acts for the people of the object's service (`act_for` on `<service>/user:<id>`), and the
/// person holds the relation.
async fn caller_holds(service: &Service, caller: &str, ask: &CallerCheck) -> Result<bool, Refusal> {
  let by = asked(&as_service(caller, ask))?;
  let Some(person) = &ask.acting_for else {
    return holds(&service.db, &by).await;
  };

  let Subject::User(user) = subject_in(person)? else {
    return Err(Refusal::bad(format!("`{person}` is no person; `for` is `user:<id>`")));
  };
  let Object::Kept(object) = &by.object else {
    return Ok(false);
  };
  let namespace = object.split_once('/').map_or("", |(namespace, _)| namespace);
  let acting = Asked {
    subject: by.subject.clone(),
    relation: "act_for",
    object: Object::Kept(format!("{namespace}/user:{user}")),
  };

  if !holds(&service.db, &acting).await? {
    return Ok(false);
  }

  holds(
    &service.db,
    &Asked {
      subject: Subject::User(user),
      relation: by.relation,
      object: by.object,
    },
  )
  .await
}

async fn check_route(State(service): State<Service>, Body(ask): Body<CallerCheck>) -> Answer<CallerAnswer> {
  let Some(caller) = service.identities.caller(&ask.key) else {
    return Ok(Json(CallerAnswer {
      caller: None,
      holds: false,
    }));
  };
  let holding = caller_holds(&service, &caller, &ask).await?;

  Ok(Json(CallerAnswer {
    caller: Some(caller),
    holds: holding,
  }))
}
