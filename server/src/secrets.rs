//! The secret store (docs/accounts.md, 「The secret store」; docs/boundary.md, 「The secret store」): the front of
//! bmo-secret, the service that keeps the data root's `env/` as one file under each secret's name, which every unit
//! reads its secrets from by that name. Whose space is whose is judged here alone: the platform's space, which is the
//! store's own folder, held by every platform administrator and read by every unit for the deployment's secrets, a
//! person's, by their user, and an organisation unit's, held by whoever may change the unit's link of `secret.kinds`
//! now, by the delegation chain's own rule. A space becomes the key the store is asked under — its own folder for the
//! platform's, `users/<user>` for a person's, `units/<unit>` for a unit's — carried as one percent-encoded path
//! segment, and the store is never told what the key means. The store names no kind: a listed secret's kind is read
//! off the line keys the store answers for it (docs/accounts.md, 「Secret kinds」). The store writes a value under a
//! name and answers the name, its size and its time; no route reads a value back, and nothing here logs one. A name
//! that could never stand in the platform's space is refused before the store is asked, and what the store refuses
//! for the call is answered to the caller under the store's own code, status and sentence, which name neither a
//! value nor the name or key they were about.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{Path as Segment, Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::routing::{get, put};
use axum::{Json, Router};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bmo_web_client::{OWNER_KEY, Secret, SecretAsk, SecretEncoding, SecretKind, Secrets, WireError};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use sumida::api::authz::Authz;

use crate::routes::user_in;
use crate::secret_kinds;
use crate::users::user_subject;
use crate::{Refusal, Service, one};

/// What the value a name held before is kept under at the store: the name, then this. No name the store takes ends in
/// it, which is why a name ending so is refused here as elsewhere.
pub const PREVIOUS: &str = ".previous";
/// The longest name the store takes, so the name with its suffix stays a file name.
pub const NAME_MAX: usize = 200;
/// The folder under the store's own that every person's space but the administrator's stands in, and so a name no
/// secret of the platform's space takes.
const PEOPLE: &str = "users";
/// The folder under the store's own that every organisation unit's space stands in, and so another name no secret of
/// the platform's space takes.
const UNITS: &str = "units";
/// The key of the store's own folder, which is the platform's space. The store names its folder by the key its own
/// settings hold, `root` where they name none, and refuses that space any removal.
const ROOT: &str = "root";

/// Whose secrets a call reaches: the platform's, the store's own folder, which every platform administrator holds
/// and every unit reads the deployment's secrets from, or another person's, by their user.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Space {
  Administrator,
  Person(i32),
  /// An organisation unit's, held by whoever may change the unit's link of `secret.kinds` now (docs/accounts.md,
  /// 「The secret store」).
  Unit(i32),
}

impl Space {
  /// The key of the space's folder at the store: the store's own folder for the platform's space, and a folder under
  /// it named by the person's or the unit's id for every other.
  fn key(self) -> String {
    match self {
      Self::Administrator => ROOT.to_owned(),
      Self::Person(user) => format!("{PEOPLE}/{user}"),
      Self::Unit(unit) => format!("{UNITS}/{unit}"),
    }
  }

  /// Whether the space takes `name`: a plain file name, and in the platform's space never the folder every person's or
  /// every unit's space stands in.
  fn takes(self, name: &str) -> Result<(), Refusal> {
    named(name)?;

    if self == Self::Administrator && (name == PEOPLE || name == UNITS) {
      return Err(
        Refusal::bad(format!(
          "`{name}` is a folder other people's or organisations' secrets stand in, and no secret's name"
        ))
        .coded("bad-name"),
      );
    }

    Ok(())
  }
}

/// What a write did: made a name, or replaced the value one held.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Written {
  Made,
  Replaced,
}

/// Whether `name` is one the store takes: a plain file name of letters, digits, `.`, `_` and `-`, beginning with
/// no dot and not ending in `.previous`. The refusal does not repeat the name, since a value pasted into the wrong
/// box would be repeated with it.
pub fn named(name: &str) -> Result<(), Refusal> {
  let plain = !name.is_empty()
    && name.len() <= NAME_MAX
    && name
      .bytes()
      .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
    && !name.starts_with('.')
    && !name.ends_with(PREVIOUS);

  if plain {
    Ok(())
  } else {
    Err(
      Refusal::bad(format!(
        "the name is no secret's: a plain file name of at most {NAME_MAX} letters, digits, `.`, `_` and `-`, \
         beginning with no dot and not ending in `{PREVIOUS}`"
      ))
      .coded("bad-name"),
    )
  }
}

/// One part of the store's address as one path segment: every byte outside the letters, digits, `.`, `_` and `-` the
/// store takes in a key or a name is percent-encoded, so the `/` between two parts of a space key travels as `%2F`
/// (bmo-secret's `docs/api.md`, 「Wire format」).
fn segment(part: &str) -> String {
  let mut encoded = String::with_capacity(part.len());

  for byte in part.bytes() {
    if byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-') {
      encoded.push(byte as char);
    } else {
      encoded.push_str(&format!("%{byte:02X}"));
    }
  }

  encoded
}

/// One secret as the store answers it: its name, its size and when it last changed, and the keys of its lines where
/// the store read the file as lines. The keys are answered for a listed secret alone, never for a write, and never
/// carried on to a caller, which is answered the kind read off them (docs/accounts.md, 「The secret store」). No
/// value stands in this.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
  name: String,
  bytes: i64,
  changed_at: i64,
  #[serde(default)]
  keys: Vec<String>,
}

/// Every secret a space holds, as the store answers them, in the order of their names.
#[derive(Deserialize)]
struct Listed {
  secrets: Vec<Stored>,
}

/// What a space holds, as the store counts it: the files under its folder, a value kept before among them.
#[derive(Deserialize)]
struct Files {
  files: i64,
}

/// bmo-secret, the secret store, as this service asks it (docs/boundary.md, 「Calls the server makes」): the address
/// and bearer its `secrets` settings name, reached on the road the base's transport gives it.
pub struct SecretService {
  base: String,
  token: String,
  key: Option<String>,
  http: reqwest::Client,
}

/// No bearer is ever said, so a debug print of the client says which it holds and nothing more.
impl std::fmt::Debug for SecretService {
  fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    formatter
      .debug_struct("SecretService")
      .field("base", &self.base)
      .field("token", &format_args!("(held)"))
      .field("key", &self.key.as_ref().map(|_| format_args!("(held)")))
      .finish()
  }
}

fn unreached(call: &str, why: impl std::fmt::Display) -> Refusal {
  Refusal::new(StatusCode::BAD_GATEWAY, format!("the secret store did not answer {call}: {why}"))
}

/// The code a refusal of the store is answered to the caller under, where the call is what the store refused:
/// bmo-secret's `docs/api.md`, 「Codes」. None where the store refused for its own bearer or its own folder, which is
/// no caller's refusal, and none where the store's answer named no code it has.
fn carried(code: &str) -> Option<&'static str> {
  match code {
    "bad-space" => Some("bad-space"),
    "bad-name" => Some("bad-name"),
    "empty-value" => Some("empty-value"),
    "bad-value" => Some("bad-value"),
    "not-text" => Some("not-text"),
    "not-found" => Some("not-found"),
    "secret-exists" => Some("secret-exists"),
    "not-a-file" => Some("not-a-file"),
    "not-a-folder" => Some("not-a-folder"),
    "name-is-a-folder" => Some("name-is-a-folder"),
    "failed" => Some("failed"),
    _ => None,
  }
}

/// A refusal of the store's, as this service's own: its status, its code and its sentence, which repeat neither a
/// value nor the name or key they are about. Where the store refused for itself, or answered no refusal, the call
/// failed.
async fn refused(answer: reqwest::Response, call: &str) -> Refusal {
  let status = answer.status();

  match answer.json::<WireError>().await {
    Err(_) => unreached(call, format!("it answered {status}")),
    Ok(said) => match carried(&said.code) {
      Some(code) => Refusal::new(status, said.error).coded(code),
      None => unreached(call, format!("it answered {status} `{}`", said.code)),
    },
  }
}

/// The key of a space a removal may take: a person's or a unit's, never the platform's (docs/accounts.md,
/// 「Deleting an account for good」).
fn removable(space: Space) -> Result<String, Refusal> {
  match space {
    Space::Administrator => Err(Refusal::forbidden("the platform's space is never removed")),
    space => Ok(space.key()),
  }
}

impl SecretService {
  /// A client of the store at a plain `http:` address; any other address is refused.
  pub fn new(base: &str, token: &str) -> Result<Self, String> {
    if !base.starts_with("http://") {
      return Err(format!("the secret store's address {base} is not an http: address"));
    }

    let base = base.trim_end_matches('/').to_owned();

    // The road is the base's: the store's socket where one answers beside the port of its address on this machine,
    // the address itself everywhere else.
    Ok(Self {
      http: bmo_app_transport::apply(reqwest::Client::builder(), &base)
        .build()
        .expect("a client with no TLS always builds"),
      base,
      token: token.to_owned(),
      key: None,
    })
  }

  /// The same client calling under the service's own `key`, where one is held.
  #[must_use]
  pub fn keyed(mut self, key: Option<String>) -> Self {
    self.key = key;
    self
  }

  /// The store's address for the parts of a path, each carried as one segment.
  fn at(&self, parts: &[&str]) -> String {
    let path = parts.iter().map(|part| format!("/{}", segment(part))).collect::<String>();

    format!("{}{path}", self.base)
  }

  /// One call sent under the service's key or its token (`crate::keyed`), its answer refused as this service's own
  /// where it is no success. The body of a write travels as the call brought it, so no value is re-written on the way.
  async fn send(
    &self,
    method: Method,
    path: &str,
    body: Option<&SecretAsk>,
    call: &str,
  ) -> Result<reqwest::Response, Refusal> {
    let mut request = self.http.request(method, path);

    if let Some(body) = body {
      request = request.json(body);
    }

    let answer = crate::keyed::send(request, self.key.as_deref(), &self.token)
      .await
      .map_err(|why| unreached(call, why))?;

    if answer.status().is_success() {
      return Ok(answer);
    }

    Err(refused(answer, call).await)
  }

  /// An answer read, where an answer that does not read is the store's failure to answer.
  async fn read<T: DeserializeOwned>(answer: reqwest::Response, call: &str) -> Result<T, Refusal> {
    answer.json::<T>().await.map_err(|why| unreached(call, why))
  }

  /// Every secret a space holds, in the order of their names, each with the line keys the store read of it; none
  /// where the space holds none.
  async fn list(&self, space: Space) -> Result<Vec<Stored>, Refusal> {
    let call = "a space's secrets";
    let answer = self
      .send(Method::GET, &self.at(&["spaces", &space.key(), "secrets"]), None, call)
      .await?;

    Ok(Self::read::<Listed>(answer, call).await?.secrets)
  }

  /// `ask` written under `name` in a space, and what the store said of the name: whether it made it or replaced the
  /// value it held.
  async fn write(&self, space: Space, name: &str, ask: &SecretAsk) -> Result<(Stored, Written), Refusal> {
    let call = "a secret written";
    let answer = self
      .send(Method::PUT, &self.at(&["spaces", &space.key(), "secrets", name]), Some(ask), call)
      .await?;
    let written = match answer.status() {
      StatusCode::CREATED => Written::Made,
      StatusCode::OK => Written::Replaced,
      status => return Err(unreached(call, format!("it answered {status}"))),
    };

    Ok((Self::read::<Stored>(answer, call).await?, written))
  }

  /// The secret under `name` in a space taken away; 404 `not-found` where none stands under the name.
  async fn remove(&self, space: Space, name: &str) -> Result<(), Refusal> {
    self
      .send(
        Method::DELETE,
        &self.at(&["spaces", &space.key(), "secrets", name]),
        None,
        "a secret removed",
      )
      .await?;

    Ok(())
  }

  /// Whether a secret stands under `name` in a space, as its holders list them: a name the store takes standing as
  /// a regular file. Nothing of the secret is answered, and the caller learns only that it stands.
  pub async fn name_stands(&self, space: Space, name: &str) -> Result<bool, Refusal> {
    Ok(self.list(space).await?.iter().any(|secret| secret.name == name))
  }

  /// How many files a person's or a unit's space holds, every file under its folder counted, a value kept before
  /// among them; none where the folder does not stand. The platform's space is no space a removal reaches, and is
  /// refused (docs/accounts.md, 「Deleting an account for good」).
  pub async fn files_in(&self, space: Space) -> Result<i64, Refusal> {
    let key = removable(space)?;
    let call = "what a space holds";
    let answer = self.send(Method::GET, &self.at(&["spaces", &key]), None, call).await?;

    Ok(Self::read::<Files>(answer, call).await?.files)
  }

  /// A person's or a unit's space removed whole, answering how many files it held; a space whose folder does not
  /// stand holds none and is removed already. The platform's space is refused.
  pub async fn remove_space(&self, space: Space) -> Result<i64, Refusal> {
    let key = removable(space)?;
    let call = "a space removed";
    let answer = self.send(Method::DELETE, &self.at(&["spaces", &key]), None, call).await?;

    Ok(Self::read::<Files>(answer, call).await?.files)
  }
}

/// Every secret the store listed, answered to the caller with the kind its keys read as among `kinds` and with no
/// word of the keys themselves (docs/accounts.md, 「The secret store」).
fn answered(listed: Vec<Stored>, kinds: &[SecretKind]) -> Vec<Secret> {
  listed
    .into_iter()
    .map(|secret| {
      let keys: Vec<&str> = secret.keys.iter().map(String::as_str).collect();

      Secret {
        name: secret.name,
        bytes: secret.bytes,
        changed_at: secret.changed_at,
        kind: secret_kinds::read_off(&keys, kinds).map(str::to_owned),
      }
    })
    .collect()
}

/// The call is made for a platform administrator, as sumida holds the user it names; `what` is what the refusal says
/// is the administrator's.
pub async fn administrator<C: sea_orm::ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  what: &str,
) -> Result<(), Refusal> {
  crate::readers::administrator(db, headers, what).await.map(|_| ())
}

/// Which of a person's spaces a call asks, as its query string carries it: `own=true` the person's own folder whatever
/// their standing, where what is theirs and never the platform's stands, a messenger account's sign-in among it.
#[derive(Debug, Default, Deserialize)]
pub struct SpaceAsk {
  own: Option<String>,
}

impl SpaceAsk {
  // Whether the call asks the person's own folder; a value other than `true` or `false` is refused.
  fn own(&self) -> Result<bool, Refusal> {
    match self.own.as_deref() {
      None | Some("false") => Ok(false),
      Some("true") => Ok(true),
      Some(_) => Err(Refusal::bad("`own` is true or false")),
    }
  }
}

/// The space the path's user holds, for a call made by that user alone, as the console hands on the login's
/// user: their own under the people's folder where the call asks it, else the platform's where sumida names them a
/// platform administrator now, and their own otherwise. A user the service holds none of is absent.
async fn space_of(
  service: &Service,
  headers: &HeaderMap,
  user: &str,
  ask: &SpaceAsk,
) -> Result<Space, Refusal> {
  let own = ask.own()?;
  let user = user_in(user)?;
  let key = headers.get(OWNER_KEY).and_then(|key| key.to_str().ok()).and_then(crate::ids::parsed);

  if key != Some(user) {
    return Err(Refusal::forbidden(
      "a person's secrets are their own: the call's `Owner-Key` is not the space's user",
    ));
  }

  let stands = one(&service.db, r#"SELECT 1 AS "one" FROM "users" WHERE "id" = $1"#, vec![user.into()])
    .await?
    .is_some();

  if !stands {
    return Err(Refusal::absent(format!("no user {user}")));
  }

  if own {
    return Ok(Space::Person(user));
  }

  let administrator = Authz::is_superuser(&user_subject(&service.db, user).await?, &service.db).await?;

  Ok(if administrator { Space::Administrator } else { Space::Person(user) })
}

/// The space of the unit the path names, for a call made by whoever may change the unit's link of `secret.kinds`
/// now, as the delegation chain judges it: a head of the unit under no lock above it. A unit that does not stand, or
/// stands in a company other than the reader's, is absent to anyone else; one of the reader's own company is refused.
async fn unit_space_of(service: &Service, headers: &HeaderMap, unit: &str) -> Result<Space, Refusal> {
  let db = &service.db;
  let reader = crate::readers::reader(db, headers).await?;
  let unit = crate::units::unit_in(unit)?;
  // The kind as this service declares it: who writes a link reads its levels and its permission, never its choices.
  let kind = secret_kinds::chain_kind(Vec::new());
  let standing = crate::chain::standing(db, &reader, &kind, crate::chain::Link::Unit(unit)).await?;

  if standing.writable {
    return Ok(Space::Unit(unit));
  }

  if standing.path.units.first() != reader.company.as_ref() {
    return Err(Refusal::absent(format!("no unit {unit}")));
  }

  Err(Refusal::forbidden(
    "a unit's secrets are its heads': the call's `Owner-Key` may not change the unit's `secret.kinds` now",
  ))
}

/// The bytes a value carries under its encoding. A value that does not decode is refused naming nothing of it.
pub fn bytes_of(value: &str, encoding: SecretEncoding) -> Result<Vec<u8>, Refusal> {
  match encoding {
    SecretEncoding::Text => Ok(value.as_bytes().to_vec()),
    SecretEncoding::Base64 => STANDARD.decode(value).map_err(|_| {
      Refusal::bad("the value does not decode as base64 under the standard alphabet").coded("bad-value")
    }),
  }
}

fn store_of(service: &Service) -> Result<Arc<SecretService>, Refusal> {
  service.secrets.clone().ok_or_else(|| {
    Refusal::new(
      StatusCode::SERVICE_UNAVAILABLE,
      "the server's settings name no secret service, `secrets.base` and `secrets.token`",
    )
    .coded("no-secret-store")
  })
}

/// The store's routes, which the server mounts among those that need the model in force.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/{user}/secrets", get(list))
    .route("/users/{user}/secrets/{name}", put(write).delete(delete))
    .route("/units/{unit}/secrets", get(unit_list))
    .route("/units/{unit}/secrets/{name}", put(unit_write).delete(unit_delete))
}

/// `GET /units/{unit}/secrets`: every secret's name, size and time in the unit's space, as a person's are listed.
pub async fn unit_list(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment(unit): Segment<String>,
) -> Result<Json<Secrets>, Refusal> {
  let space = unit_space_of(&service, &headers, &unit).await?;
  let store = store_of(&service)?;
  let kinds = secret_kinds::kept(&service.db).await?;

  Ok(Json(Secrets {
    secrets: answered(store.list(space).await?, &kinds),
  }))
}

/// `PUT /units/{unit}/secrets/{name}`: a value written under a name in the unit's space, as a person's is.
pub async fn unit_write(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment((unit, name)): Segment<(String, String)>,
  body: Bytes,
) -> Result<(StatusCode, Json<Secret>), Refusal> {
  let space = unit_space_of(&service, &headers, &unit).await?;

  put_in(&service, space, name, &body).await
}

/// `DELETE /units/{unit}/secrets/{name}`: the secret taken away in the unit's space.
pub async fn unit_delete(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment((unit, name)): Segment<(String, String)>,
) -> Result<StatusCode, Refusal> {
  let space = unit_space_of(&service, &headers, &unit).await?;
  let store = store_of(&service)?;

  space.takes(&name)?;
  store.remove(space, &name).await?;

  Ok(StatusCode::NO_CONTENT)
}

// The value refused where it reads as a secret kind the space's chain is not offered; a value that reads as no
// kind, one that is not text, and the platform's own space are passed over (docs/accounts.md, 「Secret kinds」). The
// keys are read of the value in hand, the same lines the store would answer keys of.
async fn offered_kind(service: &Service, space: Space, value: &[u8]) -> Result<(), Refusal> {
  let subject = match space {
    Space::Administrator => return Ok(()),
    Space::Person(user) => crate::chain::Subject::Person(user),
    Space::Unit(unit) => crate::chain::Subject::Unit(unit),
  };
  let Some(text) = std::str::from_utf8(value).ok() else {
    return Ok(());
  };
  let Some(keys) = secret_kinds::line_keys(text) else {
    return Ok(());
  };
  let kinds = secret_kinds::kept(&service.db).await?;
  let Some(read) = secret_kinds::read_off(&keys, &kinds) else {
    return Ok(());
  };

  if secret_kinds::offered(&service.db, subject)
    .await
    .is_some_and(|allowed| !allowed.contains(read))
  {
    return Err(
      Refusal::forbidden(format!("the secret kind `{read}` is not offered down this chain"))
        .coded("kind-not-offered"),
    );
  }

  Ok(())
}

// A value written under a name in a space, answered with the status of what the write did. A file that reads as
// one of the secret kinds is refused where that kind is not offered down the space's chain (`secret.kinds`).
async fn put_in(
  service: &Service,
  space: Space,
  name: String,
  body: &[u8],
) -> Result<(StatusCode, Json<Secret>), Refusal> {
  let ask: SecretAsk = serde_json::from_slice(body).map_err(|_| {
    Refusal::bad("the body does not read as a secret's `value`, `replace?` and `encoding?`")
  })?;
  let store = store_of(service)?;
  let value = bytes_of(&ask.value, ask.encoding)?;

  offered_kind(service, space, &value).await?;
  space.takes(&name)?;

  let (kept, written) = store.write(space, &name, &ask).await?;
  let status = match written {
    Written::Made => StatusCode::CREATED,
    Written::Replaced => StatusCode::OK,
  };

  Ok((
    status,
    Json(Secret {
      name: kept.name,
      bytes: kept.bytes,
      changed_at: kept.changed_at,
      kind: None,
    }),
  ))
}

/// `GET /users/{user}/secrets`: every secret's name, size and time in the user's space, and the kind each reads as.
pub async fn list(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment(user): Segment<String>,
  Query(ask): Query<SpaceAsk>,
) -> Result<Json<Secrets>, Refusal> {
  let space = space_of(&service, &headers, &user, &ask).await?;
  let store = store_of(&service)?;
  let kinds = secret_kinds::kept(&service.db).await?;

  Ok(Json(Secrets {
    secrets: answered(store.list(space).await?, &kinds),
  }))
}

/// `PUT /users/{user}/secrets/{name}`: a value written under a name in the user's space. The body is read here
/// rather than by the routes' own reader, whose refusal repeats what did not read, so no refusal carries a value.
pub async fn write(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment((user, name)): Segment<(String, String)>,
  Query(ask): Query<SpaceAsk>,
  body: Bytes,
) -> Result<(StatusCode, Json<Secret>), Refusal> {
  let space = space_of(&service, &headers, &user, &ask).await?;

  put_in(&service, space, name, &body).await
}

/// `DELETE /users/{user}/secrets/{name}`: the secret taken away in the user's space.
pub async fn delete(
  State(service): State<Service>,
  headers: HeaderMap,
  Segment((user, name)): Segment<(String, String)>,
  Query(ask): Query<SpaceAsk>,
) -> Result<StatusCode, Refusal> {
  let space = space_of(&service, &headers, &user, &ask).await?;
  let store = store_of(&service)?;

  space.takes(&name)?;
  store.remove(space, &name).await?;

  Ok(StatusCode::NO_CONTENT)
}
