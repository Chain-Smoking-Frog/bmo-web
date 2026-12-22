//! The service's routes (docs/boundary.md, 「What the server serves」): sumida's own as sumida mounts them,
//! and the deployment's own, every one of them but the health under the server's bearer token, and every one
//! but the health, the model's state and the move refused while the model is not in force.

use std::sync::Arc;
use std::sync::atomic::Ordering;

use axum::extract::rejection::JsonRejection;
use axum::extract::{FromRequest, Path, Request, State};
use axum::http::{StatusCode, header};
use axum::middleware::{Next, from_fn, from_fn_with_state};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use bmo_web_client::{
  Health as WireHealth, ModelState as WireModel, Moved as WireMoved, PhoneAdopted as WireAdopted,
  PhoneHolder as WireHolder, PhoneMade as WireMade, Rendered as WireRendered, SenderLink as WireSenderLink,
  SenderLinks as WireSenderLinks, SenderUser as WireSenderUser, Senders as WireSenders, SendersAsk,
  UserSenders as WireUserSenders, UserView as WireUser, UsersAsk, UsersSenders as WireUsersSenders,
};
use sea_orm::DatabaseConnection;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};
use sumida::api::Sumida;
use sumida::api::authz::Authz;

use crate::admission::{Gate, admit, identify};
use crate::data_move::{MoveAsk, moved, run_move};
use crate::ids::{parsed, shown};
use crate::receiver::Receiver;
use crate::rules::RULES;
use crate::settings::Names;
use crate::users::{link, linked_senders, user_of_sender, user_subject, users_and_senders};
use crate::{Refusal, Service, VERSION, all, one, phones, words};

/// Where sumida's own router is mounted: apart from the deployment's routes, whose paths other units name
/// and some of which sumida's own (its users among them) would take.
pub const SUMIDA_ROOT: &str = "/sumida";

/// sumida's rules and the deployment's, read and held to the database: every table a rule reads stands, and
/// every relation they declare is written where a grant names it. A database the rules do not fit is refused
/// before anything is answered. `names` fill the pack's lines that name one, and `zone` is the zone a moment a
/// line names is told in.
pub async fn stand(
  db: DatabaseConnection,
  receiver: Arc<dyn Receiver>,
  names: Names,
  zone: chrono_tz::Tz,
) -> Result<Service, Refusal> {
  Authz::install_rules(RULES)?;
  Authz::boot_or_abort(&db).await?;
  Authz::sync_schema(&db).await?;
  // A user who stood before the console's sections did is given the defaults in force, once, and agent
  // management's old single section is moved to its five parts.
  crate::sections::backfill(&db).await?;
  crate::sections::backfill_rooms_write(&db).await?;
  crate::sections::split_agents(&db).await?;
  crate::sections::backfill_supply(&db).await?;
  // The setting kinds the service's own consumers keep on the delegation chain, each declared by its consumer.
  for kind in [
    crate::agents::personalize_kind(),
    crate::agents::given_kind(),
    crate::agents::default_kinds()[0].clone(),
    crate::agents::default_kinds()[1].clone(),
    crate::supply::allowance_kind(),
    crate::supply::organisation_kind(),
    crate::supply::accounts_kind(),
    crate::security::second_factor_kind(),
    crate::security::mail::system_kind(),
  ] {
    crate::chain::declare(&db, &kind).await?;
  }
  // `secret.kinds` takes its choices from the registry, so it stands after the rules have seeded it; the
  // system mail moves once off the settings row it stood in before the chain.
  crate::secret_kinds::sync_chain(&db).await?;
  crate::security::mail::seed_once(&db).await?;
  // The supply kinds no consumer reads any more stand no longer (docs/accounts.md, 「Supply」).
  crate::supply::retire_kinds(&db).await?;
  // The chat services' kinds stand once the receiver answers, without holding the service's start on it.
  {
    let (db, receiver) = (db.clone(), receiver.clone());

    tokio::spawn(async move { crate::messengers::declare_at_start(&db, receiver.as_ref()).await });
  }

  let identities = crate::verbs::data_root()
    .map_err(|crate::verbs::Refused(why)| Refusal::new(StatusCode::SERVICE_UNAVAILABLE, why))?
    .join(crate::callers::FOLDER);

  Ok(Service {
    db,
    receiver,
    names: Arc::new(names),
    seen_in_force: Arc::default(),
    watching: crate::watching::state(),
    secrets: None,
    nodes: None,
    pairings: Arc::default(),
    agency: Arc::new(crate::agency::NoAgency),
    node_probe: Arc::new(crate::node_probe::NoProbe),
    zone,
    mail: Arc::new(crate::security::mail::NoMail),
    tickets: Arc::default(),
    identities: Arc::new(crate::callers::Identities::in_folder(identities)),
    owners: Arc::default(),
  })
}

/// Every route, with sumida's sessions on Valkey under them; the deployment's own take `token` as their
/// bearer.
pub async fn in_force(service: Service, token: String) -> Result<Router, Refusal> {
  let settings = sumida::infra::settings::get();
  let store = sumida::infra::session::new_store(&settings.session)
    .await
    .map_err(|why| Refusal::new(StatusCode::SERVICE_UNAVAILABLE, format!("the session store: {why}")))?;
  // A session's idle window is extended at every request it is read on, so a console in use stays signed
  // in, as `docs/web.md` 「Access」 has it.
  let sessions = sumida::api::layer::session::new(store)
    .await
    .map_err(|why| Refusal::new(StatusCode::SERVICE_UNAVAILABLE, format!("the session layer: {why}")))?
    .with_always_save(true);
  let gate = Gate {
    service: service.clone(),
    token: token.into(),
  };
  // Outermost the key is read, then the call is admitted, then the model's gate; the health stands outside all three.
  let guarded = own()
    .route_layer(from_fn_with_state(service.clone(), model_gate))
    .merge(model())
    .route_layer(from_fn_with_state(gate.clone(), admit))
    .route_layer(from_fn_with_state(gate, identify));

  Ok(
    Router::new()
      .nest(
        SUMIDA_ROOT,
        Sumida::new(RULES)
          .set_state(&service)
          .router()
          .layer(from_fn_with_state(service.clone(), crate::security::sign_in::sumida_guard)),
      )
      .merge(guarded)
      .route("/health", get(health))
      .layer(sessions)
      .with_state(service)
      .layer(settings.session.ip_source.clone().into_extension())
      .layer(from_fn(spoken_language)),
  )
}

/// Every request answered in the language it asks for (docs/language-pack.md, 「How each side reads it」): the
/// first of its `Accept-Language` tags the pack holds, and the source where it names none, as a unit asking on its
/// own account does.
pub async fn spoken_language(request: Request, next: Next) -> Response {
  let language = request
    .headers()
    .get(header::ACCEPT_LANGUAGE)
    .and_then(|value| value.to_str().ok())
    .and_then(crate::lang::Language::accepted)
    .unwrap_or(crate::lang::Language::SOURCE);

  crate::lang::speaking(language, next.run(request)).await
}

/// Whether the model is in force: the data move has been written, which once seen stays.
async fn standing(service: &Service) -> Result<bool, Refusal> {
  if service.seen_in_force.load(Ordering::Relaxed) {
    return Ok(true);
  }

  let now = moved(&service.db).await?;

  if now {
    service.seen_in_force.store(true, Ordering::Relaxed);
  }

  Ok(now)
}

// The routes that need the model in force are refused, naming why, until it is.
async fn model_gate(State(service): State<Service>, request: Request, next: Next) -> Response {
  match standing(&service).await {
    Ok(true) => next.run(request).await,
    Ok(false) => not_in_force().into_response(),
    Err(refusal) => refusal.into_response(),
  }
}

fn not_in_force() -> Refusal {
  Refusal::new(
    StatusCode::SERVICE_UNAVAILABLE,
    "the model is not in force: the data move has not been written",
  )
  .coded("not-in-force")
}

/// A JSON body, refused with 400 naming what is wrong where it does not read as the route's shape.
pub struct Body<T>(pub T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for Body<T> {
  type Rejection = Refusal;

  async fn from_request(request: Request, state: &S) -> Result<Self, Refusal> {
    Json::<T>::from_request(request, state)
      .await
      .map(|Json(value)| Body(value))
      .map_err(|why: JsonRejection| Refusal::bad(format!("the body does not read: {}", why.body_text())))
  }
}

pub(crate) type Answer<T> = Result<Json<T>, Refusal>;
type Done = Result<StatusCode, Refusal>;

pub(crate) fn user_in(path: &str) -> Result<i32, Refusal> {
  parsed(path).ok_or_else(|| Refusal::bad(format!("`{path}` is no user's id")))
}

/// The routes that stand whether or not the model is in force: its state, the move that brings it, and the
/// fixed lines, which read no account.
fn model() -> Router<Service> {
  Router::new()
    .route("/accounts/model", get(model_route))
    .route("/accounts/move", post(move_route))
    .route("/words/render", post(render_route))
}

/// The routes that need the model in force.
fn own() -> Router<Service> {
  Router::new()
    .route("/senders/{sender}/user", get(sender_user))
    .route("/senders/users", post(sender_links))
    .route("/users/senders", post(users_senders))
    .route("/users/{user}", get(user_route))
    .route("/users/{user}/senders", get(user_senders))
    .route("/users/{user}/senders/{sender}", axum::routing::put(link_route))
    .route("/users/{user}/password", post(password_route))
    .route("/users/{user}/name", post(name_route))
    .route("/phones", post(phone_make))
    .route("/phones/adopt", post(phone_adopt))
    .route("/phones/who", post(phone_who))
    .route("/phones/{hash}", axum::routing::delete(phone_delete))
    .route("/watching", get(crate::watching::get).put(crate::watching::put))
    .merge(crate::profiles::routes())
    .merge(crate::security::routes())
    .merge(crate::agents::routes())
    .merge(crate::people::routes())
    .merge(crate::roster::routes())
    .merge(crate::sections::routes())
    .merge(crate::secrets::routes())
    .merge(crate::secret_kinds::routes())
    .merge(crate::units::routes())
    .merge(crate::tree_edits::routes())
    .merge(crate::unit_pictures::routes())
    .merge(crate::user_pictures::routes())
    .merge(crate::lent_pictures::routes())
    .merge(crate::catalogue::routes())
    .merge(crate::acting::routes())
    .merge(crate::messengers::routes())
    .merge(crate::node_services::routes())
    .merge(crate::posts::routes())
    .merge(crate::lines::routes())
    .merge(crate::subtree::routes())
    .merge(crate::org_memory::routes())
    .merge(crate::relations::routes())
    .merge(crate::callers::routes())
    .merge(crate::designed::routes())
    .merge(crate::attachments::routes())
    .merge(crate::owners::routes())
    .merge(crate::entry::routes())
    .merge(crate::invites::routes())
    .merge(crate::machines::routes())
    .merge(crate::node_installs::routes())
    .merge(crate::machine_shares::routes())
    .merge(crate::pairings::routes())
    .merge(crate::desktop_machines::routes())
    .merge(crate::supply::routes::routes())
    .merge(crate::chain::routes::routes())
    .merge(crate::removal::routes())
    .merge(crate::room_moves::routes())
}

async fn health(State(service): State<Service>) -> Json<WireHealth> {
  let in_force = standing(&service).await.unwrap_or(false);

  Json(WireHealth {
    ok: true,
    version: VERSION.to_owned(),
    in_force,
  })
}

async fn model_route(State(service): State<Service>) -> Answer<WireModel> {
  if standing(&service).await? {
    Ok(Json(WireModel {
      in_force: true,
      why: None,
    }))
  } else {
    Ok(Json(WireModel {
      in_force: false,
      why: Some(not_in_force().detail),
    }))
  }
}

async fn move_route(State(service): State<Service>, Body(ask): Body<MoveAsk>) -> Answer<WireMoved> {
  let moved = run_move(&service.db, ask).await?;

  Ok(Json(WireMoved {
    done: moved.done,
    written: moved.written,
    administrator: moved.administrator.map(shown),
  }))
}

async fn sender_user(State(service): State<Service>, Path(sender): Path<i64>) -> Answer<WireSenderUser> {
  let user = user_of_sender(&service.db, sender)
    .await?
    .ok_or_else(|| Refusal::absent(format!("sender {sender} is linked to no user")))?;

  Ok(Json(WireSenderUser { user: shown(user) }))
}

/// `POST /senders/users`: the senders asked after that are linked to a user, and whether each may sign in.
async fn sender_links(
  State(service): State<Service>,
  Body(ask): Body<SendersAsk>,
) -> Answer<WireSenderLinks> {
  let links = linked_senders(&service.db, &ask.senders)
    .await?
    .into_iter()
    .map(|link| WireSenderLink {
      sender: link.sender,
      user: shown(link.user),
      signs_in: link.signs_in,
    })
    .collect();

  Ok(Json(WireSenderLinks { links }))
}

/// `POST /users/senders`: the users asked after, each with the sender ids linked to them, so one call answers an
/// account's every identity (`docs/accounts.md`, 「Users and senders」).
async fn users_senders(
  State(service): State<Service>,
  Body(ask): Body<UsersAsk>,
) -> Answer<WireUsersSenders> {
  let users = users_and_senders(&service.db, &ask.users)
    .await?
    .into_iter()
    .map(|(user, senders)| WireUserSenders {
      user: shown(user),
      senders,
    })
    .collect();

  Ok(Json(WireUsersSenders { users }))
}

async fn senders_of(service: &Service, user: i32) -> Result<Vec<i64>, Refusal> {
  all(
    &service.db,
    r#"SELECT "sender_id" FROM "user_senders" WHERE "user_id" = $1 ORDER BY "sender_id""#,
    vec![i64::from(user).into()],
  )
  .await?
  .iter()
  .map(|row| Ok(row.try_get::<i64>("", "sender_id")?))
  .collect()
}

/// A user as the console reads them: their login, the person's name, whether they are the platform
/// administrator, and the sender ids linked to them.
async fn user_route(State(service): State<Service>, Path(user): Path<String>) -> Answer<WireUser> {
  let user = user_in(&user)?;
  let db = &service.db;
  let row = one(
    db,
    r#"SELECT "username", COALESCE("full_name", '') AS "full_name" FROM "users" WHERE "id" = $1"#,
    vec![user.into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;
  let name: String = row.try_get("", "username")?;
  let full_name: String = row.try_get("", "full_name")?;
  let administrator = Authz::is_superuser(&user_subject(db, user).await?, db).await?;
  let senders = senders_of(&service, user).await?;

  Ok(Json(WireUser {
    user: shown(user),
    name,
    full_name,
    administrator,
    senders,
  }))
}

async fn user_senders(State(service): State<Service>, Path(user): Path<String>) -> Answer<WireSenders> {
  let user = user_in(&user)?;

  one(&service.db, r#"SELECT "id" FROM "users" WHERE "id" = $1"#, vec![user.into()])
    .await?
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;

  Ok(Json(WireSenders {
    senders: senders_of(&service, user).await?,
  }))
}

/// A sender linked to a user where it is linked to none, by the user themselves or by a platform administrator: the
/// user `Owner-Key` names is the account linked, or holds sumida's `admin` on the platform's root (docs/accounts.md,
/// 「Users and senders」). The console's server links each account's identity on the record road so, as that account.
async fn link_route(
  State(service): State<Service>,
  headers: axum::http::HeaderMap,
  Path((user, sender)): Path<(String, String)>,
) -> Done {
  let by = crate::readers::actor(&headers).ok_or_else(|| {
    Refusal::forbidden(
      "a sender is linked by its account or a platform administrator, and the call names no user",
    )
  })?;
  let user = user_in(&user)?;
  let allowed = by == user
    || match user_subject(&service.db, by).await {
      Ok(subject) => Authz::is_superuser(&subject, &service.db).await?,
      Err(refusal) if refusal.status == StatusCode::NOT_FOUND => false,
      Err(refusal) => return Err(refusal),
    };

  if !allowed {
    return Err(Refusal::forbidden(
      "a sender is linked by its account or a platform administrator: the call's `Owner-Key` is neither",
    ));
  }

  let sender: i64 =
    sender.parse().map_err(|_| Refusal::bad(format!("`{sender}` is no sender's number")))?;

  one(&service.db, r#"SELECT "id" FROM "users" WHERE "id" = $1"#, vec![user.into()])
    .await?
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;
  link(&service.db, sender, user).await?;

  Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct PasswordAsk {
  current: String,
  next: String,
}

#[derive(Deserialize)]
struct NameAsk {
  name: String,
}

/// A password changed on the strength of the current one, and every other session of the account ended: where the
/// call names its own session in `Session-Id`, a fresh one is answered for it, set on the answer; where it names
/// none, every session ends (docs/accounts.md, 「Sessions and devices」).
async fn password_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: axum::http::HeaderMap,
  mut session: sumida::infra::session::UserSession,
  Body(ask): Body<PasswordAsk>,
) -> Done {
  let user = user_in(&user)?;

  crate::users::change_password(&service.db, user, &ask.current, &ask.next).await?;

  // The same password again, as a check of the current one alone, ends nothing.
  if ask.next == ask.current {
    return Ok(StatusCode::NO_CONTENT);
  }

  if headers.contains_key(bmo_web_client::SESSION_ID) {
    crate::security::account::renew(&service, &headers, &mut session, user).await?;
  } else {
    crate::security::end_sessions(&service.db, user).await?;
  }

  crate::security::links::changed(&service, user).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn name_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  Body(ask): Body<NameAsk>,
) -> Done {
  crate::users::rename(&service.db, user_in(&user)?, &ask.name).await?;

  Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct UserAsk {
  #[serde(deserialize_with = "crate::ids::user")]
  user: i32,
}

#[derive(Deserialize)]
struct AdoptAsk {
  token: String,
  #[serde(deserialize_with = "crate::ids::user")]
  user: i32,
}

#[derive(Deserialize)]
struct KeyAsk {
  key: String,
}

async fn phone_make(State(service): State<Service>, Body(ask): Body<UserAsk>) -> Answer<WireMade> {
  let made = phones::make(&service.db, ask.user).await?;

  Ok(Json(WireMade {
    key: made.key,
    hash: made.hash,
  }))
}

async fn phone_adopt(State(service): State<Service>, Body(ask): Body<AdoptAsk>) -> Answer<WireAdopted> {
  Ok(Json(WireAdopted {
    hash: phones::adopt(&service.db, &ask.token, ask.user).await?,
  }))
}

async fn phone_who(State(service): State<Service>, Body(ask): Body<KeyAsk>) -> Answer<WireHolder> {
  let holder = phones::holder(&service.db, &ask.key).await?;

  Ok(Json(WireHolder {
    user: holder.user,
    name: holder.name,
    hash: holder.hash,
  }))
}

async fn phone_delete(State(service): State<Service>, Path(hash): Path<String>) -> Done {
  phones::delete(&service.db, &hash).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn render_route(
  State(service): State<Service>,
  Body(asked): Body<Map<String, Value>>,
) -> Answer<WireRendered> {
  Ok(Json(WireRendered {
    text: words::rendered(&service.db, service.agency.as_ref(), asked, &service.names, service.zone)
      .await?,
  }))
}
