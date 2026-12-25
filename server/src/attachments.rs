//! What attaches (bmo-app-sdk's `docs/attach.md`, which states the contract): each service's own statement of where
//! it answers, its name and what others may link to, filed under the namespace of the key it was made with.

use std::collections::{BTreeMap, BTreeSet};
use std::net::{IpAddr, Ipv4Addr};

use axum::extract::{Extension, Path, State};
use axum::http::StatusCode;
use axum::routing::{delete, get};
use axum::{Json, Router};
use bmo_web_client::{AttachedKind, Attachment, AttachmentList, AttachmentWrite, Extends};
use reqwest::Url;
use sea_orm::ConnectionTrait;

use crate::callers::Caller;
use crate::relations::named;
use crate::routes::{Answer, Body};
use crate::{Refusal, Service, all, run};

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/attachments", get(list_route).put(put_route).delete(withdraw_route))
    .route("/attachments/{namespace}", delete(remove_route))
}

/// The namespace of the key a call names; a call with none states nothing.
pub(crate) fn keyed(caller: Caller) -> Result<String, Refusal> {
  caller.0.ok_or_else(|| {
    Refusal::new(
      StatusCode::UNAUTHORIZED,
      "what attaches is stated under the key of the service that states it, and the call names none",
    )
  })
}

/// Whether an `http` address stays on this machine or a private network.
fn stays_private(host: &str) -> bool {
  let v4 = |ip: Ipv4Addr| {
    let [first, second, ..] = ip.octets();

    ip.is_loopback()
      || ip.is_private()
      || ip.is_link_local()
      || (first == 100 && (64..128).contains(&second))
  };

  if host == "localhost" {
    return true;
  }

  match host
    .trim_start_matches('[')
    .trim_end_matches(']')
    .parse::<IpAddr>()
    .map(|ip| ip.to_canonical())
  {
    Ok(IpAddr::V4(ip)) => v4(ip),
    Ok(IpAddr::V6(ip)) => ip.is_loopback() || ip.is_unique_local() || ip.is_unicast_link_local(),
    Err(_) => false,
  }
}

/// The address a caller sends its key to: absolute `http` or `https`, with no user information, query or fragment,
/// and `http` only where it stays private.
fn address_of(text: &str) -> Result<(), Refusal> {
  let refused =
    |why: &str| Err(Refusal::bad(format!("`{text}` is no address a service is called at: {why}")));
  let Ok(url) = Url::parse(text) else {
    return refused("it is not an absolute address");
  };

  if !matches!(url.scheme(), "http" | "https") {
    return refused("it is neither http nor https");
  }

  let Some(host) = url.host_str() else {
    return refused("it names no host");
  };

  if !url.username().is_empty() || url.password().is_some() {
    return refused("it carries user information");
  }

  if url.query().is_some() || url.fragment().is_some() {
    return refused("it carries a query or a fragment");
  }

  if url.scheme() == "http" && !stays_private(host) {
    return refused("an http address stands on this machine or a private network");
  }

  Ok(())
}

fn named_by_language(what: &str, name: &BTreeMap<String, String>, icon: &str) -> Result<(), Refusal> {
  if !name.contains_key("en") || name.values().any(|word| word.trim().is_empty()) {
    return Err(Refusal::bad(format!(
      "{what} names itself by language, `en` among them, with no empty word"
    )));
  }

  if icon.trim().is_empty() {
    return Err(Refusal::bad(format!("{what} names no icon")));
  }

  Ok(())
}

fn taken(ask: &AttachmentWrite) -> Result<(), Refusal> {
  address_of(&ask.address)?;
  named_by_language("an attachment", &ask.name, &ask.icon)?;

  let mut kinds = BTreeSet::new();

  for link in &ask.links {
    if !named(&link.kind) || !kinds.insert(&link.kind) {
      return Err(Refusal::bad(format!("`{}` is no kind named once", link.kind)));
    }

    named_by_language("a link kind", &link.name, &link.icon)?;
  }

  extends_taken(&ask.extends)
}

/// A slot's name, `<owner>/<name>`; who names it and what it means is its user's.
fn slot(text: &str) -> bool {
  text.split_once('/').is_some_and(|(owner, name)| named(owner) && named(name))
}

fn path(text: &str) -> bool {
  text.starts_with('/') && !text.split('/').any(|part| part == "." || part == "..")
}

fn extends_taken(extends: &Extends) -> Result<(), Refusal> {
  if let Some(fill) = extends.fills.iter().find(|fill| !slot(&fill.slot)) {
    return Err(Refusal::bad(format!("`{}` is no slot, `<owner>/<name>`", fill.slot)));
  }

  if let Some(section) = &extends.section {
    if !named(&section.id) {
      return Err(Refusal::bad(format!("`{}` is no section", section.id)));
    }

    if let Some(open) = section.open.iter().find(|open| !path(open)) {
      return Err(Refusal::bad(format!("`{open}` is no path")));
    }
  }

  if let Some(removal) = extends.removal.as_deref().filter(|removal| !path(removal)) {
    return Err(Refusal::bad(format!("`{removal}` is no path")));
  }

  if extends.words.values().any(|by_language| !by_language.contains_key("en")) {
    return Err(Refusal::bad("each sentence is stated by language, `en` among them"));
  }

  Ok(())
}

/// What a row keeps of an attachment beside the service and its address.
#[derive(serde::Serialize, serde::Deserialize)]
struct Offered {
  name: BTreeMap<String, String>,
  icon: String,
  links: Vec<AttachedKind>,
  #[serde(flatten)]
  extends: Extends,
}

/// Every attachment, in name order.
pub(crate) async fn standing<C: ConnectionTrait>(db: &C) -> Result<Vec<Attachment>, Refusal> {
  let rows = all(
    db,
    r#"SELECT "service", "address", "offer" FROM "attachments" ORDER BY "service""#,
    vec![],
  )
  .await?;

  rows
    .iter()
    .map(|row| {
      let offer: String = row.try_get("", "offer")?;
      let Offered {
        name,
        icon,
        links,
        extends,
      } = serde_json::from_str(&offer)
        .map_err(|why| Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, why.to_string()))?;

      Ok(Attachment {
        service: row.try_get("", "service")?,
        address: row.try_get("", "address")?,
        name,
        icon,
        links,
        extends,
      })
    })
    .collect()
}

/// The address of the service filling `slot`, the first by name; none where nothing fills it.
pub(crate) async fn filling<C: ConnectionTrait>(db: &C, slot: &str) -> Result<Option<String>, Refusal> {
  Ok(
    standing(db)
      .await?
      .into_iter()
      .find(|attachment| attachment.extends.fills.iter().any(|fill| fill.slot == slot))
      .map(|attachment| attachment.address.trim_end_matches('/').to_owned()),
  )
}

async fn put_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Body(ask): Body<AttachmentWrite>,
) -> Result<StatusCode, Refusal> {
  let namespace = keyed(caller)?;
  taken(&ask)?;
  let offered = serde_json::to_string(&Offered {
    name: ask.name,
    icon: ask.icon,
    links: ask.links,
    extends: ask.extends,
  })
  .map_err(|why| Refusal::bad(why.to_string()))?;

  run(
    &service.db,
    r#"INSERT INTO "attachments" ("service", "address", "offer") VALUES ($1, $2, $3)
       ON CONFLICT ("service") DO UPDATE SET "address" = $2, "offer" = $3"#,
    vec![namespace.into(), ask.address.into(), offered.into()],
  )
  .await?;
  crate::sections::grant_attached(&service.db).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn take(service: &Service, namespace: String) -> Result<StatusCode, Refusal> {
  run(&service.db, r#"DELETE FROM "attachments" WHERE "service" = $1"#, vec![namespace.into()]).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn withdraw_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
) -> Result<StatusCode, Refusal> {
  take(&service, keyed(caller)?).await
}

/// A service's removal withdraws it, and its requests, on the server's token alone; a call under a key withdraws its own only.
async fn remove_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Path(namespace): Path<String>,
) -> Result<StatusCode, Refusal> {
  if caller.0.is_some_and(|own| own != namespace) {
    return Err(Refusal::forbidden("a key withdraws its own service's attachment alone"));
  }

  crate::designed::withdraw_requests(&service, &namespace).await?;
  take(&service, namespace).await
}

async fn list_route(State(service): State<Service>) -> Answer<AttachmentList> {
  Ok(Json(AttachmentList {
    attachments: standing(&service.db).await?,
  }))
}
