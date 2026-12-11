//! Who may call the service at all (docs/accounts.md, 「Where it answers」): a call on the server's bearer token, as
//! every call was before keys, or a call by a unit's key, the key sent as `Caller-Key` or as the bearer itself. A
//! key is judged by a relation the service's own declaration (`relations.toml`) holds: the door, or the class of
//! the route a few units alone may reach. A key known but holding no relation is refused 403, a call carrying
//! neither token nor key 401, and a service that cannot say refuses: nothing is allowed on a failed check.

use std::sync::Arc;

use axum::extract::{Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use bmo_web_client::CALLER_KEY;

use crate::callers::Caller;
use crate::relations::{Asked, Object, Subject, holds};
use crate::{Refusal, Service};

/// The door of the service: a unit's key that holds `member` on it may call any route no class names.
pub const DOOR: &str = "web/account-service:root";
/// The account model, which a call naming no person reads where its key holds `viewer` on it.
pub const MODEL: &str = "web/account-model:root";
/// The model's state and the one-time move.
const MOVE: &str = "web/account-move:root";
const SUPPLY_HOOK: &str = "web/supply-hook:root";
const WATCHING: &str = "web/watching:root";
const NODE_INSTALLS: &str = "web/node-installs:root";
const ROOM_READS: &str = "web/room-reads:root";

/// What admits a call: the service, and the server's bearer token, the old road, which an empty token never matches.
#[derive(Clone)]
pub struct Gate {
  pub service: Service,
  pub token: Arc<str>,
}

/// Whether a call is a unit's own, naming no person: one that stands on the bearer token alone, or whose key holds
/// the account model. The routes that answer such a call the account model's reads take it from the request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OwnCall(pub bool);

/// The relation a route class asks of a key and the object it asks it on.
pub struct Class {
  pub object: &'static str,
  pub relation: &'static str,
}

/// The class of a route: a few routes answer one unit or two, every other the door.
pub fn class_of(method: &Method, path: &str) -> Class {
  let under =
    |prefix: &str| path == prefix || path.strip_prefix(prefix).is_some_and(|rest| rest.starts_with('/'));
  let reading = method == Method::GET || method == Method::HEAD;
  let by_method = || if reading { "viewer" } else { "editor" };

  if under("/accounts/model") || under("/accounts/move") {
    Class {
      object: MOVE,
      relation: "member",
    }
  } else if under("/supply/hook") {
    Class {
      object: SUPPLY_HOOK,
      relation: "editor",
    }
  } else if under("/watching") {
    Class {
      object: WATCHING,
      relation: by_method(),
    }
  } else if under("/room-moves") {
    Class {
      object: ROOM_READS,
      relation: "editor",
    }
  } else if ["/node-installs", "/node-install-scripts", "/desktop-machines", "/desktop/pairings"]
    .iter()
    .any(|prefix| under(prefix))
  {
    Class {
      object: NODE_INSTALLS,
      relation: by_method(),
    }
  } else {
    Class {
      object: DOOR,
      relation: "member",
    }
  }
}

/// The token a request presents as its bearer.
fn presented(headers: &HeaderMap) -> Option<&str> {
  headers
    .get(header::AUTHORIZATION)
    .and_then(|value| value.to_str().ok())
    .and_then(|value| value.strip_prefix("Bearer "))
}

fn on_token(gate: &Gate, headers: &HeaderMap) -> bool {
  !gate.token.trim().is_empty() && presented(headers) == Some(&*gate.token)
}

/// Reads the call's key into the request's `Caller`: the unit `Caller-Key` names, else the unit the bearer names where
/// it is a key and not the server's token, none where neither does, and a refusal where a key names no unit the service
/// knows.
pub async fn identify(State(gate): State<Gate>, mut request: Request, next: Next) -> Response {
  let identities = &gate.service.identities;
  let caller = match request.headers().get(CALLER_KEY) {
    Some(value) => match value.to_str().ok().and_then(|key| identities.caller(key)) {
      Some(namespace) => Some(namespace),
      None => {
        return Refusal::new(StatusCode::UNAUTHORIZED, "the caller's key is not known").into_response();
      }
    },
    None if on_token(&gate, request.headers()) => None,
    None => presented(request.headers()).and_then(|key| identities.caller(key)),
  };

  request.extensions_mut().insert(Caller(caller));

  next.run(request).await
}

fn service_holds(namespace: &str, relation: &'static str, object: &str) -> Asked {
  Asked {
    subject: Subject::Service(namespace.to_owned()),
    relation,
    object: Object::Kept(object.to_owned()),
  }
}

/// Admits a call. The server's token admits it as before. A key admits it where the unit holds the route's class, and
/// where the call names a person in `Owner-Key`, only where the unit also holds `act_for` on that person, so a key
/// acts for the people it was given and no others. A call naming no person is marked a unit's own where it stands on
/// the token alone or its key holds the account model.
pub async fn admit(State(gate): State<Gate>, mut request: Request, next: Next) -> Response {
  let caller = request.extensions().get::<Caller>().and_then(|caller| caller.0.clone());
  let class = class_of(request.method(), request.uri().path());

  match judged(&gate, request.headers().clone(), caller, class).await {
    Ok(own) => {
      request.extensions_mut().insert(OwnCall(own));

      next.run(request).await
    }
    Err(refusal) => refusal.into_response(),
  }
}

async fn judged(
  gate: &Gate,
  headers: HeaderMap,
  caller: Option<String>,
  class: Class,
) -> Result<bool, Refusal> {
  let db = &gate.service.db;
  let headers = &headers;
  let by_token = on_token(gate, headers);
  let person = crate::readers::actor(headers);

  let namespace = match (caller.as_deref(), by_token) {
    (None, true) => return Ok(crate::readers::names_no_person(headers)),
    (None, false) => {
      return Err(Refusal::new(StatusCode::UNAUTHORIZED, "the token or the key is missing or wrong"));
    }
    (Some(namespace), _) => namespace,
  };

  if !by_token && !holds(db, &service_holds(namespace, class.relation, class.object)).await? {
    return Err(Refusal::forbidden(format!(
      "`{namespace}` holds no `{}` on `{}`",
      class.relation, class.object
    )));
  }

  if let Some(user) = person
    && !holds(db, &service_holds(namespace, "act_for", &format!("web/user:{user}"))).await?
  {
    return Err(Refusal::forbidden(format!("`{namespace}` holds no `act_for` on the people of `web`")));
  }

  Ok(
    crate::readers::names_no_person(headers)
      && holds(db, &service_holds(namespace, "viewer", MODEL)).await?,
  )
}
