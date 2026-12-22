//! The relations each service declares it needs (docs/accounts.md, 「Relations」): the grants a unit's design holds
//! that no person gave, as `service:<ns>` reading another service's objects or everyone reading a public one. A
//! declaration is the whole list of one service, sent under its key; each line is written as a tuple given by
//! `designed` and kept as a row, so a line a later list leaves out is taken away unless the tuple was given by
//! another road or another service still declares it.

use std::collections::BTreeSet;

use axum::extract::{Extension, State};
use axum::http::StatusCode;
use axum::routing::put;
use axum::{Json, Router};
use bmo_web_client::{DesignedList, DesignedRelation, DesignedRelations, DesignedService};
use sea_orm::TransactionTrait;
use sumida::api::authz::Authz;
use sumida::api::authz::write::TupleWrite;

use crate::callers::Caller;
use crate::relations::{
  KIND_WIDE_RELATIONS, OBJECT, Subject, asked, kept, key_of, kind_wide_object, refused_write,
};
use crate::routes::{Answer, Body};
use crate::{Refusal, Service, all, one, run};

/// What a tuple a declaration writes records as its giver.
const GIVER: &str = "designed";

/// The service's own declaration, `relations.toml` at the repository's root, compiled in.
pub const OWN: &str = include_str!("../../relations.toml");

/// The file a declaration is read from: its `[[relation]]` tables.
#[derive(serde::Deserialize)]
struct Declaration {
  #[serde(default)]
  relation: Vec<DesignedRelation>,
}

/// The lines a declaration's text holds, as the wire carries them.
pub fn read_lines(text: &str) -> Result<Vec<DesignedRelation>, String> {
  toml::from_str::<Declaration>(text)
    .map(|declaration| declaration.relation)
    .map_err(|why| format!("the relations do not read: {why}"))
}

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new().route("/relations/designed", put(put_route).get(get_route))
}

/// A line of a declaration, read.
struct Line {
  subject: Subject,
  key: String,
  relation: &'static str,
  object: String,
  why: String,
}

/// One line read off the wire: its object stands in the caller's own namespace, and its subject is one a declaration
/// takes: a service, everyone, every person, the system or an object, never a person or a unit by number or a link.
fn line_in(namespace: &str, line: &DesignedRelation) -> Result<Line, Refusal> {
  let wire = bmo_web_client::Relation {
    subject: line.subject.clone(),
    relation: line.relation.clone(),
    object: line.object.clone(),
    expires_at: None,
  };
  let asked = asked(&wire)?;
  let object = kept(&asked)?.to_owned();

  if !object.starts_with(&format!("{namespace}/")) {
    return Err(Refusal::bad(format!(
      "`{object}` is not an object of `{namespace}`: a service declares relations on its own objects, `{namespace}/…`"
    )));
  }

  if matches!(asked.subject, Subject::User(_) | Subject::Unit(_) | Subject::Link(_)) {
    return Err(Refusal::bad(format!(
      "`{}` is no subject a declaration takes: one is `service:<namespace>`, `service:*`, `public:anyone`, `user:*`, \
       `system:root` or an object",
      line.subject
    )));
  }

  if asked.subject == Subject::AnyService && !matches!(asked.relation, "viewer" | "editor") {
    return Err(Refusal::bad(format!(
      "`service:*` takes viewer and editor alone, not {}",
      asked.relation
    )));
  }

  if kind_wide_object(&object) && !KIND_WIDE_RELATIONS.contains(&asked.relation) {
    return Err(Refusal::bad(format!(
      "`{object}` stands for every object of a kind and takes {} alone",
      KIND_WIDE_RELATIONS.join(", ")
    )));
  }

  if line.why.trim().is_empty() {
    return Err(Refusal::bad(format!(
      "`{} {} {}` says no why",
      line.subject, line.relation, line.object
    )));
  }

  Ok(Line {
    key: key_of(&asked.subject).key(),
    subject: asked.subject,
    relation: asked.relation,
    object,
    why: line.why.clone(),
  })
}

/// The wire form of a line's subject, relation and object, which the rows hold.
type Triple = (String, String, String);

/// A declaration made whole: the rows of the service replaced by the lines, each new line's tuple written where none
/// stands, and each tuple a dropped line stood for taken where it was given by a declaration and no other service
/// declares it. The statements run in one transaction, apart from any other declaration's.
async fn declare(service: &Service, namespace: &str, lines: &[Line]) -> Result<(), Refusal> {
  let transaction = service.db.begin().await?;

  all(&transaction, "SELECT pg_advisory_xact_lock(hashtext('designed_relations'))", vec![]).await?;

  let before: BTreeSet<Triple> = all(
    &transaction,
    r#"SELECT "subject", "relation", "object" FROM "designed_relations" WHERE "service" = $1"#,
    vec![namespace.into()],
  )
  .await?
  .iter()
  .map(|row| Ok((row.try_get("", "subject")?, row.try_get("", "relation")?, row.try_get("", "object")?)))
  .collect::<Result<_, Refusal>>()?;

  run(
    &transaction,
    r#"DELETE FROM "designed_relations" WHERE "service" = $1"#,
    vec![namespace.into()],
  )
  .await?;

  let mut now = BTreeSet::new();

  for line in lines {
    let triple = (subject_text(&line.subject), line.relation.to_owned(), line.object.clone());

    if !now.insert(triple.clone()) {
      continue;
    }

    run(
      &transaction,
      r#"INSERT INTO "designed_relations" ("service", "subject", "relation", "object", "why")
         VALUES ($1, $2, $3, $4, $5)"#,
      vec![
        namespace.into(),
        triple.0.into(),
        triple.1.into(),
        triple.2.into(),
        line.why.clone().into(),
      ],
    )
    .await?;

    let stands = one(
      &transaction,
      &format!(
        r#"SELECT 1 FROM "relation_tuples"
           WHERE "resource_type" = '{OBJECT}' AND "resource_id" = $1 AND "relation" = $2 AND "subject_key" = $3"#
      ),
      vec![line.object.clone().into(), line.relation.into(), line.key.clone().into()],
    )
    .await?
    .is_some();

    if !stands {
      Authz::write_unchecked(
        TupleWrite::new(OBJECT, &line.object, line.relation, key_of(&line.subject)),
        GIVER,
        &transaction,
      )
      .await
      .map_err(refused_write)?;
    }
  }

  for (subject, relation, object) in before.difference(&now) {
    let declared_elsewhere = one(
      &transaction,
      r#"SELECT 1 FROM "designed_relations" WHERE "subject" = $1 AND "relation" = $2 AND "object" = $3"#,
      vec![subject.clone().into(), relation.clone().into(), object.clone().into()],
    )
    .await?
    .is_some();

    if declared_elsewhere {
      continue;
    }

    let key = key_of(&crate::relations::subject_in(subject)?).key();

    run(
      &transaction,
      &format!(
        r#"DELETE FROM "relation_tuples"
           WHERE "resource_type" = '{OBJECT}' AND "resource_id" = $1 AND "relation" = $2 AND "subject_key" = $3
             AND "created_by" = '{GIVER}'"#
      ),
      vec![object.clone().into(), relation.clone().into(), key.into()],
    )
    .await?;
  }

  transaction.commit().await?;

  Ok(())
}

/// The service's own relations written into its own store as it starts, through the code `PUT /relations/designed`
/// runs for any service: no call is made, since this service is the one that holds them. A line the rules do not
/// take refuses the whole declaration.
pub async fn declare_own(service: &Service) -> Result<(), Refusal> {
  let lines = read_lines(OWN)
    .map_err(Refusal::bad)?
    .iter()
    .map(|line| line_in(crate::UNIT, line))
    .collect::<Result<Vec<_>, _>>()?;

  declare(service, crate::UNIT, &lines).await
}

/// A subject as it is written on the wire.
fn subject_text(subject: &Subject) -> String {
  match subject {
    Subject::User(user) => format!("user:{user}"),
    Subject::Unit(unit) => format!("unit:{unit}"),
    Subject::System => "system:root".to_owned(),
    Subject::Service(namespace) => format!("service:{namespace}"),
    Subject::AnyService => "service:*".to_owned(),
    Subject::Public => "public:anyone".to_owned(),
    Subject::SignedIn => "user:*".to_owned(),
    Subject::Link(hash) => format!("link:{hash}"),
    Subject::Object(name) => name.clone(),
  }
}

async fn put_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Body(ask): Body<DesignedRelations>,
) -> Result<StatusCode, Refusal> {
  let Some(namespace) = caller.0 else {
    return Err(Refusal::new(
      StatusCode::UNAUTHORIZED,
      "a declaration is made under the key of the service that makes it, and the call names none",
    ));
  };
  let lines = ask
    .relations
    .iter()
    .map(|line| line_in(&namespace, line))
    .collect::<Result<Vec<_>, _>>()?;

  declare(&service, &namespace, &lines).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn get_route(State(service): State<Service>) -> Answer<DesignedList> {
  let rows = all(
    &service.db,
    r#"SELECT "service", "subject", "relation", "object", "why" FROM "designed_relations"
       ORDER BY "service", "object", "relation", "subject""#,
    vec![],
  )
  .await?;
  let mut services: Vec<DesignedService> = Vec::new();

  for row in rows {
    let name: String = row.try_get("", "service")?;
    let line = DesignedRelation {
      subject: row.try_get("", "subject")?,
      relation: row.try_get("", "relation")?,
      object: row.try_get("", "object")?,
      why: row.try_get("", "why")?,
    };

    match services.last_mut() {
      Some(last) if last.service == name => last.relations.push(line),
      _ => services.push(DesignedService {
        service: name,
        relations: vec![line],
      }),
    }
  }

  Ok(Json(DesignedList { services }))
}
