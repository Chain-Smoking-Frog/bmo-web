//! bmo-secret, the secret store, stood in on loopback for the tests (bmo-secret's `docs/api.md` and
//! `docs/store.md`; docs/accounts.md, 「The secret store」): its routes held in memory and answered with the
//! contract's shapes and codes, and never a value. A space is held under the key it stands by, and every call is
//! recorded with its bearer and the path it arrived on, so a test reads the keys and names a front sent — percent-encoding and all —
//! beside the answers it was given. The time a write answers is drawn from a counter of the stand-in's own, never
//! from the clock, and the store comes down when its guard goes.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};

use axum::body::Bytes;
use axum::extract::{Path, Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, put};
use axum::{Json, Router};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bmo_web_server::secrets::SecretService;
use serde::Deserialize;
use serde_json::{Value, json};

/// The one unit's key the store takes beside its token.
pub const KEY: &str = "the console's key";

/// bmo-secret, the secret store, stood in on loopback.
pub struct Secrets {
  /// The address the store answers at, `http://` and its port.
  pub address: String,
  /// The token every route takes.
  pub token: String,
  standing: Standing,
  serving: tokio::task::JoinHandle<Result<(), std::io::Error>>,
}

/// The suffix a value kept before stands under, and the longest name or key part the store takes.
const PREVIOUS: &str = ".previous";
const PLAIN_MAX: usize = 200;
/// The most parts a space key has, and the longest one of them.
const KEY_PARTS_MAX: usize = 4;
const KEY_PART_MAX: usize = 64;
/// The largest file whose line keys the store answers.
const KEYS_MAX: u64 = 16 * 1024;
/// The key of the store's own folder, which no removal takes.
const ROOT_SPACE: &str = "root";
/// The value a test plants without naming one.
const HELD: &str = "a value";

/// One file a space holds: its bytes, which no route answers, and the time it last changed.
#[derive(Clone)]
struct Kept {
  bytes: Vec<u8>,
  changed_at: i64,
}

/// What the store holds behind its routes.
#[derive(Clone)]
struct Standing {
  /// Every space that stands, by its key, with the files under it by their names.
  spaces: Arc<Mutex<BTreeMap<String, BTreeMap<String, Kept>>>>,
  /// Every call answered: its method and the path it arrived on.
  asked: Arc<Mutex<Vec<(String, String)>>>,
  /// The bearer of every call, in the order they arrived.
  bearers: Arc<Mutex<Vec<String>>>,
  changed: Arc<AtomicI64>,
  token: String,
}

/// A refusal in the store's own shape: a code and one English sentence, repeating no value, name or key.
type Refused = (StatusCode, Json<Value>);

fn refused(status: StatusCode, code: &str, why: &str) -> Refused {
  (status, Json(json!({ "code": code, "error": why })))
}

/// The bearer the call carries, or nothing.
fn bearer(headers: &HeaderMap) -> &str {
  headers
    .get(axum::http::header::AUTHORIZATION)
    .and_then(|one| one.to_str().ok())
    .and_then(|one| one.strip_prefix("Bearer "))
    .unwrap_or_default()
}

/// Whether `part` is one the store takes in a name or a key part: letters, digits, `.`, `_` and `-`, at most two
/// hundred bytes, beginning with no dot and not ending in `.previous`.
fn plain(part: &str) -> bool {
  !part.is_empty()
    && part.len() <= PLAIN_MAX
    && part
      .bytes()
      .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
    && !part.starts_with('.')
    && !part.ends_with(PREVIOUS)
}

/// Whether `key` names a space: at most four parts of at most sixty-four bytes, the whole at most two hundred
/// (bmo-secret's `docs/store.md`, 「The space keys」).
fn key_taken(key: &str) -> bool {
  let parts: Vec<&str> = key.split('/').collect();

  !key.is_empty()
    && key.len() <= PLAIN_MAX
    && parts.len() <= KEY_PARTS_MAX
    && parts.iter().all(|part| part.len() <= KEY_PART_MAX && plain(part))
}

/// Whether the space `space` stands under the folder `key` names: below it, or anywhere at all where `key` is the
/// store's own folder.
fn under(key: &str, space: &str) -> bool {
  key == ROOT_SPACE || (space != key && space.strip_prefix(key).is_some_and(|rest| rest.starts_with('/')))
}

/// How many files stand under the folder `key` names, the spaces under it among them and a value kept before among
/// them (bmo-secret's `docs/api.md`, GET `/spaces/{spaceKey}`).
fn held(spaces: &BTreeMap<String, BTreeMap<String, Kept>>, key: &str) -> i64 {
  spaces
    .iter()
    .filter(|(space, _)| *space == key || under(key, space))
    .map(|(_, files)| files.len() as i64)
    .sum()
}

/// The keys the store answers for a file: the text before each `=` of every line, in the order of the lines, repeats
/// among them — for a file of at most sixteen KiB that reads as UTF-8 text whose every line carries an `=`, and
/// nothing at all for any other file (bmo-secret's `docs/store.md`, 「What is read of a file, and what never is」).
fn line_keys(bytes: &[u8]) -> Option<Vec<&str>> {
  if bytes.len() as u64 > KEYS_MAX {
    return None;
  }

  let text = std::str::from_utf8(bytes).ok()?;

  text.lines().map(|line| line.split_once('=').map(|(key, _)| key)).collect()
}

/// The `field=value` lines of `given` laid over those of `standing`: each given line replaces the standing line of
/// its field, the field being what comes before its first `=`, every other standing line stays where it was, and a
/// field `standing` did not hold is added after them, each line ended by a newline.
fn laid_over(standing: &str, given: &str) -> String {
  let field = |line: &str| line.split_once('=').map(|(field, _)| field.trim().to_owned());
  let mut given: Vec<(Option<String>, &str)> = given
    .lines()
    .filter(|line| !line.trim().is_empty())
    .map(|line| (field(line), line))
    .collect();
  let mut lines = Vec::new();

  for line in standing.lines() {
    let replacing =
      field(line).and_then(|named| given.iter().position(|(other, _)| other.as_ref() == Some(&named)));

    match replacing {
      Some(at) => lines.push(given.remove(at).1),
      None => lines.push(line),
    }
  }

  lines.extend(given.into_iter().map(|(_, line)| line));
  lines.iter().map(|line| format!("{line}\n")).collect()
}

/// How a write asks the store to take its value. A body that does not read at all carries no value, which is what
/// the store is refused for.
#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Ask {
  value: Option<String>,
  #[serde(default)]
  replace: bool,
  #[serde(default)]
  encoding: Option<String>,
  #[serde(default)]
  fields: bool,
}

/// Every secret the space holds, in the order of their names, each with the keys of its lines where the store read
/// them, and no value among any of it.
fn listed_of(spaces: &BTreeMap<String, BTreeMap<String, Kept>>, key: &str) -> Vec<Value> {
  spaces
    .get(key)
    .map(|files| {
      files
        .iter()
        .filter(|(name, _)| plain(name))
        .map(|(name, kept)| {
          let mut said = json!({ "name": name, "bytes": kept.bytes.len(), "changedAt": kept.changed_at });

          if let Some(keys) = line_keys(&kept.bytes) {
            said["keys"] = json!(keys);
          }

          said
        })
        .collect()
    })
    .unwrap_or_default()
}

/// The store's own refusal of a key that names no space.
fn no_space() -> Refused {
  refused(StatusCode::BAD_REQUEST, "bad-space", "the key names no space")
}

/// The store's own refusal of a name that is no secret's.
fn no_name() -> Refused {
  refused(StatusCode::BAD_REQUEST, "bad-name", "the name is no secret's")
}

/// Every call is recorded as it arrived, and none is answered whose bearer is neither the token nor the key.
async fn taken(State(standing): State<Standing>, request: Request, next: Next) -> Response {
  standing
    .asked
    .lock()
    .expect("the calls are readable")
    .push((request.method().to_string(), request.uri().path().to_owned()));

  let given = bearer(request.headers()).to_owned();

  standing.bearers.lock().expect("the bearers are readable").push(given.clone());

  if given != standing.token && given != KEY {
    return refused(StatusCode::FORBIDDEN, "forbidden", "the store refuses the bearer").into_response();
  }

  next.run(request).await
}

/// GET `/health`.
async fn health() -> Json<Value> {
  Json(json!({ "ready": true, "dir": "the store's own folder" }))
}

/// GET `/spaces/{spaceKey}/secrets`.
async fn listed(State(standing): State<Standing>, Path(key): Path<String>) -> Result<Json<Value>, Refused> {
  if !key_taken(&key) {
    return Err(no_space());
  }

  let spaces = standing.spaces.lock().expect("the spaces are readable");

  Ok(Json(json!({ "secrets": listed_of(&spaces, &key) })))
}

/// PUT `/spaces/{spaceKey}/secrets/{name}`.
async fn written(
  State(standing): State<Standing>,
  Path((key, name)): Path<(String, String)>,
  body: Bytes,
) -> Result<(StatusCode, Json<Value>), Refused> {
  if !key_taken(&key) {
    return Err(no_space());
  }

  if !plain(&name) {
    return Err(no_name());
  }

  let ask: Ask = serde_json::from_slice(&body).unwrap_or_default();
  let value = match ask.encoding.as_deref().unwrap_or("text") {
    "text" => ask.value.unwrap_or_default().into_bytes(),
    "base64" => match ask.value.as_deref().map(|value| STANDARD.decode(value)).transpose() {
      Ok(bytes) => bytes.unwrap_or_default(),
      Err(_) => {
        return Err(refused(StatusCode::BAD_REQUEST, "bad-value", "the value does not decode as base64"));
      }
    },
    _ => {
      return Err(refused(StatusCode::BAD_REQUEST, "bad-value", "the encoding names none the store takes"));
    }
  };

  if value.is_empty() {
    return Err(refused(StatusCode::BAD_REQUEST, "empty-value", "the value to write is empty"));
  }

  let mut spaces = standing.spaces.lock().expect("the spaces are writable");
  let before = spaces.get(&key).and_then(|files| files.get(&name)).cloned();

  if before.is_some() && !(ask.replace || ask.fields) {
    return Err(refused(
      StatusCode::CONFLICT,
      "secret-exists",
      "a secret stands under the name, and replacing it was not asked",
    ));
  }

  let text = |bytes: &[u8]| String::from_utf8(bytes.to_vec());
  let bytes = match ask.fields {
    false => value,
    true => {
      let given = text(&value)
        .map_err(|_| refused(StatusCode::BAD_REQUEST, "not-text", "a value of fields is not text"))?;
      let over = match &before {
        None => String::new(),
        Some(standing) => text(&standing.bytes).map_err(|_| {
          refused(StatusCode::BAD_REQUEST, "not-text", "the value standing under the name is not text")
        })?,
      };

      laid_over(&over, &given).into_bytes()
    }
  };

  let made = before.is_none();
  let changed_at = standing.changed.fetch_add(1, Ordering::SeqCst) + 1;
  let files = spaces.entry(key).or_default();

  if let Some(before) = before {
    files.insert(format!("{name}{PREVIOUS}"), before);
  }

  let bytes_len = bytes.len();

  files.insert(name.clone(), Kept { bytes, changed_at });

  Ok((
    if made { StatusCode::CREATED } else { StatusCode::OK },
    Json(json!({ "name": name, "bytes": bytes_len, "changedAt": changed_at })),
  ))
}

/// DELETE `/spaces/{spaceKey}/secrets/{name}`.
async fn removed(
  State(standing): State<Standing>,
  Path((key, name)): Path<(String, String)>,
) -> Result<StatusCode, Refused> {
  if !key_taken(&key) {
    return Err(no_space());
  }

  if !plain(&name) {
    return Err(no_name());
  }

  let mut spaces = standing.spaces.lock().expect("the spaces are writable");
  let gone = refused(StatusCode::NOT_FOUND, "not-found", "no secret stands under the name");
  let Some(files) = spaces.get_mut(&key) else {
    return Err(gone);
  };

  match files.remove(&name) {
    None => Err(gone),
    Some(before) => {
      files.insert(format!("{name}{PREVIOUS}"), before);

      Ok(StatusCode::NO_CONTENT)
    }
  }
}

/// GET `/spaces/{spaceKey}`.
async fn read(State(standing): State<Standing>, Path(key): Path<String>) -> Result<Json<Value>, Refused> {
  if !key_taken(&key) {
    return Err(no_space());
  }

  let spaces = standing.spaces.lock().expect("the spaces are readable");

  Ok(Json(json!({ "key": key, "files": held(&spaces, &key) })))
}

/// DELETE `/spaces/{spaceKey}`.
async fn emptied(
  State(standing): State<Standing>,
  Path(key): Path<String>,
) -> Result<Json<Value>, Refused> {
  if !key_taken(&key) {
    return Err(no_space());
  }

  if key == ROOT_SPACE {
    return Err(refused(StatusCode::FORBIDDEN, "root-space", "the store's own folder is never removed"));
  }

  let mut spaces = standing.spaces.lock().expect("the spaces are writable");
  let files = held(&spaces, &key);

  spaces.retain(|space, _| *space != key && !under(&key, space));

  Ok(Json(json!({ "key": key, "files": files })))
}

/// The store's routes, every one under its bearer.
fn standing_in(standing: Standing) -> Router {
  Router::new()
    .route("/health", get(health))
    .route("/spaces/{key}/secrets", get(listed))
    .route("/spaces/{key}/secrets/{name}", put(written).delete(removed))
    .route("/spaces/{key}", get(read).delete(emptied))
    .layer(axum::middleware::from_fn_with_state(standing.clone(), taken))
    .with_state(standing)
}

impl Secrets {
  /// A store standing on loopback at a port of its own, its root space named as bmo-secret names it by default.
  pub async fn standing() -> Secrets {
    let token = "the store's token".to_owned();
    let standing = Standing {
      spaces: Arc::new(Mutex::new(BTreeMap::new())),
      asked: Arc::new(Mutex::new(vec![])),
      bearers: Arc::new(Mutex::new(vec![])),
      changed: Arc::new(AtomicI64::new(0)),
      token: token.clone(),
    };
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());

    // A socket standing beside the port would carry a call off this store of the test's own (docs/boundary.md,
    // 「Calls the server makes」).
    if let Some(road) = bmo_app_transport::path_for(&address) {
      let _ = std::fs::remove_file(road);
    }

    let serving = {
      let store = standing.clone();

      tokio::spawn(async move { axum::serve(listener, standing_in(store)).await })
    };

    Secrets {
      address,
      token,
      standing,
      serving,
    }
  }

  /// The client of this store, as the server's settings would hand it one.
  pub fn client(&self) -> SecretService {
    SecretService::new(&self.address, &self.token).expect("the store stands on an http: address")
  }

  /// The same store asked with another bearer, which it refuses.
  pub fn refused_client(&self) -> SecretService {
    SecretService::new(&self.address, "not the store's token").expect("an http: address is taken")
  }

  /// A space made to stand with one file under each of these names, each holding a value no route answers.
  pub fn planted(&self, key: &str, names: &[&str]) {
    for name in names {
      self.wrote(key, name, HELD);
    }
  }

  /// A space made to stand with one file of a value the test names, as a write left it.
  pub fn wrote(&self, key: &str, name: &str, value: &str) {
    let changed_at = self.standing.changed.fetch_add(1, Ordering::SeqCst) + 1;

    self
      .standing
      .spaces
      .lock()
      .expect("the spaces are writable")
      .entry(key.to_owned())
      .or_default()
      .insert(
        name.to_owned(),
        Kept {
          bytes: value.as_bytes().to_vec(),
          changed_at,
        },
      );
  }

  /// Every call the store answered: its method and the path it arrived on, percent-encoded as it came.
  pub fn calls(&self) -> Vec<(String, String)> {
    self.standing.asked.lock().expect("the calls are readable").clone()
  }

  /// The bearer of every call, in the order they arrived.
  pub fn bearers(&self) -> Vec<String> {
    self.standing.bearers.lock().expect("the bearers are readable").clone()
  }

  /// Whether the space stands at all.
  pub fn stands(&self, key: &str) -> bool {
    self.standing.spaces.lock().expect("the spaces are readable").contains_key(key)
  }

  /// How many files stand under the space's folder.
  pub fn holds(&self, key: &str) -> i64 {
    held(&self.standing.spaces.lock().expect("the spaces are readable"), key)
  }

  /// The bytes a name holds, for a test's own check that a write reached the store. No route of the store answers
  /// them, and no assertion here says what they are.
  pub fn bytes_held(&self, key: &str, name: &str) -> Option<Vec<u8>> {
    self
      .standing
      .spaces
      .lock()
      .expect("the spaces are readable")
      .get(key)
      .and_then(|files| files.get(name))
      .map(|kept| kept.bytes.clone())
  }

  /// The text a name holds, where it is text.
  pub fn text_held(&self, key: &str, name: &str) -> Option<String> {
    self
      .bytes_held(key, name)
      .map(|bytes| String::from_utf8(bytes).expect("a value of text"))
  }
}

impl Drop for Secrets {
  fn drop(&mut self) {
    self.serving.abort();
  }
}
