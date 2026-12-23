//! The relations each service declares (docs/accounts.md, 「Relations」), a whole list sent under its key. A line on
//! the service's own objects names who holds what on them, or opens it to request (`service:?`, a slot, or
//! `approved:<slot>`); a line on another's objects requests what that service opened. What stands is read off every
//! service's lines and the administrator's decisions at once, and written as tuples given by `designed`, so a tuple
//! goes where its last ground does and never one given by another road.

use std::collections::{BTreeMap, BTreeSet};

use axum::extract::{Extension, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::put;
use axum::{Json, Router};
use bmo_web_client::{
  DesignedList, DesignedRelation, DesignedRelations, DesignedService, ListedRelation, RequestDecision,
  RequestState, RequestStatus,
};
use sea_orm::{ConnectionTrait, DatabaseTransaction, TransactionTrait};
use sumida::api::authz::Authz;
use sumida::api::authz::write::TupleWrite;

use crate::callers::Caller;
use crate::relations::{
  Asked, KIND_WIDE_RELATIONS, OBJECT, Object, Subject, holds, kept, key_of, kind_wide_object, named_on,
  object_in, refused_write, subject_in,
};
use crate::routes::{Answer, Body};
use crate::{Refusal, Service, all, one, run};

/// What a tuple a declaration writes records as its giver.
const GIVER: &str = "designed";
/// The relations a request asks and an opening gives.
const REQUESTABLE: &[&str] = &["viewer", "editor", "member", "act_for"];
/// The subject of an opening to every service that asks for it.
const ASKER: &str = "service:?";
/// The prefix of a slot's opening an administrator allows each asker once.
const APPROVED: &str = "approved:";
/// The slots the platform names for what it needs itself; a slot services share is named `common/<name>`.
const SLOTS: &[&str] =
  &["agency/machines", "agency/cards", "receiver/speech", "web/raster", "web/link-preview"];
/// What no service may request: a right over how accounts and machines come to be, over who may allow requests,
/// or over the platform's secrets.
const NEVER_OPEN: &[&str] = &[
  "web/account-move:",
  "web/supply-hook:",
  "web/node-installs:",
  "web/room-reads:",
  "web/watching:",
  "web/right-decisions:",
  "secret/space:",
];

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
  Router::new()
    .route("/relations/designed", put(put_route).get(get_route))
    .route("/relations/designed/decisions", put(decide_route))
}

/// A line of a declaration, read, its subject as the rows hold it.
struct Line {
  subject: String,
  relation: &'static str,
  object: String,
  why: String,
}

/// Whether a text names a slot's facet, `<slot>:<facet>`, a slot being shared (`common/…`) or one of `SLOTS`.
fn slot_facet(text: &str) -> bool {
  let Ok(Object::Kept(_)) = object_in(text) else {
    return false;
  };
  let Some((slot, facet)) = text.split_once(':') else {
    return false;
  };

  !matches!(facet, "*" | "?") && (slot.starts_with("common/") || SLOTS.contains(&slot))
}

/// Whether a subject opens a line to request rather than naming who holds it.
fn opens(subject: &str) -> bool {
  subject == ASKER || slot_facet(subject.strip_prefix(APPROVED).unwrap_or(subject))
}

/// One line read off the wire. On the caller's own objects its subject is one a declaration takes, a service,
/// everyone, every person, the system or an object, never a person or a unit by number or a link, or it opens the
/// line to request. On another's objects the line is the caller's own request.
fn line_in(namespace: &str, line: &DesignedRelation) -> Result<Line, Refusal> {
  let object = object_in(&line.object)?;
  let relation = named_on(&line.relation, &object)?;
  let object = kept(&Asked {
    subject: Subject::Public,
    relation,
    object,
  })?
  .to_owned();
  let own = object.starts_with(&format!("{namespace}/"));
  let opening = own && opens(&line.subject);
  let subject = if opening {
    line.subject.clone()
  } else {
    let subject = subject_in(&line.subject)?;

    if matches!(subject, Subject::User(_) | Subject::Unit(_) | Subject::Link(_)) {
      return Err(Refusal::bad(format!(
        "`{}` is no subject a declaration takes: one is `service:<namespace>`, `service:*`, `public:anyone`, \
         `user:*`, `system:root` or an object, and `service:?`, a slot or `approved:<slot>` opens a line to request",
        line.subject
      )));
    }

    if subject == Subject::AnyService && !matches!(relation, "viewer" | "editor") {
      return Err(Refusal::bad(format!("`service:*` takes viewer and editor alone, not {relation}")));
    }

    subject_text(&subject)
  };

  if !own && (subject != format!("service:{namespace}") || !REQUESTABLE.contains(&relation)) {
    return Err(Refusal::bad(format!(
      "`{object}` is not an object of `{namespace}`: on another's object a service requests {} for \
       `service:{namespace}` alone",
      REQUESTABLE.join(", ")
    )));
  }

  if object.ends_with(":?") && !opening {
    return Err(Refusal::bad(format!(
      "`{object}` names the service that asks, which a line opened to request alone does"
    )));
  }

  if opening && !REQUESTABLE.contains(&relation) {
    return Err(Refusal::bad(format!("a line opened to request gives {}", REQUESTABLE.join(", "))));
  }

  if opening && NEVER_OPEN.iter().any(|closed| object.starts_with(closed)) {
    return Err(Refusal::bad(format!("`{object}` is never open to request")));
  }

  if kind_wide_object(&object) && !KIND_WIDE_RELATIONS.contains(&relation) {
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
    subject,
    relation,
    object,
    why: line.why.clone(),
  })
}

/// The wire form of a line's subject, relation and object, which the rows hold.
type Triple = (String, String, String);

/// A service, a relation and the object it asked it on.
type Request = (String, String, String);

struct Row {
  service: String,
  subject: String,
  relation: String,
  object: String,
  why: String,
}

impl Row {
  /// Whether the line stands on another service's object, which makes it a request.
  fn requests(&self) -> bool {
    !self.object.starts_with(&format!("{}/", self.service))
  }

  fn request(&self) -> Request {
    (self.service.clone(), self.relation.clone(), self.object.clone())
  }
}

/// Every declared line and every decision on a request.
struct Declared {
  rows: Vec<Row>,
  decisions: BTreeMap<Request, bool>,
}

/// What an opening gives a request: the object the right stands on, and whether an administrator allows it first.
struct Given {
  object: String,
  approval: bool,
}

impl Declared {
  async fn read<C: ConnectionTrait>(db: &C) -> Result<Self, Refusal> {
    let rows = all(
      db,
      r#"SELECT "service", "subject", "relation", "object", "why" FROM "designed_relations"
         ORDER BY "service", "object", "relation", "subject""#,
      vec![],
    )
    .await?
    .iter()
    .map(|row| {
      Ok(Row {
        service: row.try_get("", "service")?,
        subject: row.try_get("", "subject")?,
        relation: row.try_get("", "relation")?,
        object: row.try_get("", "object")?,
        why: row.try_get("", "why")?,
      })
    })
    .collect::<Result<_, Refusal>>()?;
    let decisions = all(
      db,
      r#"SELECT "service", "relation", "object", "allowed" FROM "designed_decisions""#,
      vec![],
    )
    .await?
    .iter()
    .map(|row| {
      let request = (row.try_get("", "service")?, row.try_get("", "relation")?, row.try_get("", "object")?);

      Ok((request, row.try_get("", "allowed")?))
    })
    .collect::<Result<_, Refusal>>()?;

    Ok(Self { rows, decisions })
  }

  /// What the openings give a request: `service:?` on the object asked or on the asker's own `…:?` object, or a
  /// slot's opening, the asker's name standing for `?` in the object it gives.
  fn given(&self, request: &Row) -> Vec<Given> {
    let named = |object: &str| match object.strip_suffix('?') {
      Some(kind) if kind.ends_with(':') => format!("{kind}{}", request.service),
      _ => object.to_owned(),
    };

    self
      .rows
      .iter()
      .filter(|row| !row.requests() && row.relation == request.relation && opens(&row.subject))
      .filter_map(|row| {
        let object = named(&row.object);

        if row.subject == ASKER {
          (object == request.object).then_some(Given {
            object,
            approval: false,
          })
        } else {
          let approval = row.subject.strip_prefix(APPROVED);

          (approval.unwrap_or(&row.subject) == request.object).then_some(Given {
            object,
            approval: approval.is_some(),
          })
        }
      })
      .collect()
  }

  /// The tuples the lines and decisions make stand.
  fn standing(&self) -> BTreeSet<Triple> {
    let mut standing = BTreeSet::new();

    for row in &self.rows {
      if !row.requests() {
        if !opens(&row.subject) {
          standing.insert((row.subject.clone(), row.relation.clone(), row.object.clone()));
        }

        continue;
      }

      let decided = self.decisions.get(&row.request()).copied();

      for given in self.given(row) {
        if decided != Some(false) && (!given.approval || decided == Some(true)) {
          standing.insert((row.subject.clone(), row.relation.clone(), given.object));
        }
      }
    }

    standing
  }
}

fn now() -> i64 {
  chrono::Utc::now().timestamp_millis()
}

/// The decision kept on a request.
async fn decided<C: ConnectionTrait>(
  db: &C,
  (service, relation, object): &Request,
  allowed: bool,
  by: &str,
) -> Result<(), Refusal> {
  run(
    db,
    r#"INSERT INTO "designed_decisions" ("service", "relation", "object", "allowed", "decided_by", "decided_at")
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT ("service", "relation", "object")
       DO UPDATE SET "allowed" = $4, "decided_by" = $5, "decided_at" = $6"#,
    vec![
      service.clone().into(),
      relation.clone().into(),
      object.clone().into(),
      allowed.into(),
      by.into(),
      now().into(),
    ],
  )
  .await?;

  Ok(())
}

/// A right that asks for an administrator's leave and is already held when its request first meets its opening is
/// recorded as allowed, so a service that holds it goes on holding it.
async fn carry_over(transaction: &DatabaseTransaction, declared: &mut Declared) -> Result<(), Refusal> {
  let mut held = Vec::new();

  for row in declared.rows.iter().filter(|row| row.requests()) {
    if declared.decisions.contains_key(&row.request()) {
      continue;
    }

    for given in declared.given(row).into_iter().filter(|given| given.approval) {
      let asked = Asked {
        subject: subject_in(&row.subject)?,
        relation: named_on(&row.relation, &object_in(&given.object)?)?,
        object: object_in(&given.object)?,
      };

      if holds(transaction, &asked).await? {
        held.push(row.request());
      }
    }
  }

  for request in held {
    decided(transaction, &request, true, "held").await?;
    declared.decisions.insert(request, true);
  }

  Ok(())
}

/// Writes each tuple that stands and is missing, and takes each that stood before and no longer does, where a
/// declaration gave it.
async fn settle(
  transaction: &DatabaseTransaction,
  before: &BTreeSet<Triple>,
  after: &BTreeSet<Triple>,
) -> Result<(), Refusal> {
  for (subject, relation, object) in after {
    let subject = subject_in(subject)?;
    let key = key_of(&subject);
    let stands = one(
      transaction,
      &format!(
        r#"SELECT 1 FROM "relation_tuples"
           WHERE "resource_type" = '{OBJECT}' AND "resource_id" = $1 AND "relation" = $2 AND "subject_key" = $3"#
      ),
      vec![object.clone().into(), relation.clone().into(), key.key().into()],
    )
    .await?
    .is_some();

    if !stands {
      Authz::write_unchecked(TupleWrite::new(OBJECT, object, relation, key), GIVER, transaction)
        .await
        .map_err(refused_write)?;
    }
  }

  for (subject, relation, object) in before.difference(after) {
    let key = key_of(&subject_in(subject)?).key();

    run(
      transaction,
      &format!(
        r#"DELETE FROM "relation_tuples"
           WHERE "resource_type" = '{OBJECT}' AND "resource_id" = $1 AND "relation" = $2 AND "subject_key" = $3
             AND "created_by" = '{GIVER}'"#
      ),
      vec![object.clone().into(), relation.clone().into(), key.into()],
    )
    .await?;
  }

  Ok(())
}

/// A change to the lines or the decisions, and the tuples brought to what then stands, in one transaction apart
/// from any other such change.
async fn changed(
  service: &Service,
  change: impl AsyncFnOnce(&DatabaseTransaction) -> Result<(), Refusal>,
) -> Result<(), Refusal> {
  let transaction = service.db.begin().await?;

  all(&transaction, "SELECT pg_advisory_xact_lock(hashtext('designed_relations'))", vec![]).await?;

  let before = Declared::read(&transaction).await?.standing();

  change(&transaction).await?;

  let mut declared = Declared::read(&transaction).await?;

  carry_over(&transaction, &mut declared).await?;
  settle(&transaction, &before, &declared.standing()).await?;
  transaction.commit().await?;

  Ok(())
}

/// A declaration made whole: the rows of the service replaced by the lines.
async fn declare(service: &Service, namespace: &str, lines: &[Line]) -> Result<(), Refusal> {
  changed(service, async |transaction| {
    run(
      transaction,
      r#"DELETE FROM "designed_relations" WHERE "service" = $1"#,
      vec![namespace.into()],
    )
    .await?;

    let came = now();
    let mut written = BTreeSet::new();

    for line in lines {
      if !written.insert((&line.subject, line.relation, &line.object)) {
        continue;
      }

      run(
        transaction,
        r#"INSERT INTO "designed_relations" ("service", "subject", "relation", "object", "why")
           VALUES ($1, $2, $3, $4, $5)"#,
        vec![
          namespace.into(),
          line.subject.clone().into(),
          line.relation.into(),
          line.object.clone().into(),
          line.why.clone().into(),
        ],
      )
      .await?;

      if !line.object.starts_with(&format!("{namespace}/")) {
        run(
          transaction,
          r#"INSERT INTO "designed_requests" ("service", "relation", "object", "first_at")
             VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING"#,
          vec![namespace.into(), line.relation.into(), line.object.clone().into(), came.into()],
        )
        .await?;
      }
    }

    Ok(())
  })
  .await
}

/// A removed service's requests taken away with what they gave; the decisions on them stay.
pub(crate) async fn withdraw_requests(service: &Service, namespace: &str) -> Result<(), Refusal> {
  changed(service, async |transaction| {
    run(
      transaction,
      r#"DELETE FROM "designed_relations" WHERE "service" = $1 AND NOT starts_with("object", $1 || '/')"#,
      vec![namespace.into()],
    )
    .await
    .map(|_| ())
  })
  .await
}

/// Whether a service holds `member` on `door` by its own request alone, no line of the door's owner naming it.
pub(crate) async fn only_requested<C: ConnectionTrait>(
  db: &C,
  namespace: &str,
  door: &str,
) -> Result<bool, Refusal> {
  let subject = Subject::Service(namespace.to_owned());
  let owner = door.split_once('/').map_or("", |(owner, _)| owner);

  Ok(
    one(
      db,
      &format!(
        r#"SELECT 1 FROM "designed_relations" r
           JOIN "relation_tuples" t ON t."resource_type" = '{OBJECT}' AND t."resource_id" = r."object"
             AND t."relation" = r."relation" AND t."subject_key" = $3 AND t."created_by" = '{GIVER}'
           WHERE r."service" = $1 AND r."object" = $2 AND r."relation" = 'member' AND NOT EXISTS (
             SELECT 1 FROM "designed_relations" n
             WHERE n."service" = $4 AND n."object" = $2 AND n."relation" = 'member'
               AND n."subject" IN ($5, 'service:*'))"#
      ),
      vec![
        namespace.into(),
        door.into(),
        key_of(&subject).key().into(),
        owner.into(),
        subject_text(&subject).into(),
      ],
    )
    .await?
    .is_some(),
  )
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
  let declared = Declared::read(&service.db).await?;
  let came: BTreeMap<Request, i64> = all(
    &service.db,
    r#"SELECT "service", "relation", "object", "first_at" FROM "designed_requests""#,
    vec![],
  )
  .await?
  .iter()
  .map(|row| {
    let request = (row.try_get("", "service")?, row.try_get("", "relation")?, row.try_get("", "object")?);

    Ok((request, row.try_get("", "first_at")?))
  })
  .collect::<Result<_, Refusal>>()?;
  let mut services: Vec<DesignedService> = Vec::new();

  for row in &declared.rows {
    let request = row.requests().then(|| {
      let given = declared.given(row);
      let approval = !given.is_empty() && given.iter().all(|given| given.approval);
      let state = match declared.decisions.get(&row.request()) {
        Some(false) => RequestState::Refused,
        _ if given.is_empty() => RequestState::Closed,
        None if approval => RequestState::Waiting,
        _ => RequestState::Given,
      };
      let first_at = came.get(&row.request()).copied().unwrap_or_default();
      let earliest = came
        .iter()
        .filter(|((service, ..), _)| *service == row.service)
        .map(|(_, at)| *at)
        .min();

      RequestStatus {
        open: !given.is_empty(),
        state,
        approval,
        first_at,
        added: earliest.is_some_and(|earliest| first_at > earliest),
        named: declared.rows.iter().any(|line| {
          !line.requests()
            && line.relation == row.relation
            && line.object == row.object
            && (line.subject == row.subject || line.subject == "service:*")
        }),
      }
    });
    let line = ListedRelation {
      subject: row.subject.clone(),
      relation: row.relation.clone(),
      object: row.object.clone(),
      why: row.why.clone(),
      acts_for_people: row.relation == "act_for",
      request,
    };

    match services.last_mut() {
      Some(last) if last.service == row.service => last.relations.push(line),
      _ => services.push(DesignedService {
        service: row.service.clone(),
        relations: vec![line],
      }),
    }
  }

  Ok(Json(DesignedList { services }))
}

/// An administrator allows a request or takes it back. The console alone puts it, for the person it names.
async fn decide_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  headers: HeaderMap,
  Body(ask): Body<RequestDecision>,
) -> Result<StatusCode, Refusal> {
  if caller.0.as_deref().is_some_and(|caller| caller != crate::UNIT) {
    return Err(Refusal::forbidden("a service decides no request: the console puts an administrator's"));
  }

  let by = crate::readers::administrator(&service.db, &headers, "allowing a service's request").await?;
  let request = (ask.service, ask.relation, ask.object);

  changed(&service, async |transaction| {
    one(
      transaction,
      r#"SELECT 1 FROM "designed_requests" WHERE "service" = $1 AND "relation" = $2 AND "object" = $3"#,
      vec![request.0.clone().into(), request.1.clone().into(), request.2.clone().into()],
    )
    .await?
    .ok_or_else(|| Refusal::absent("no service asked for that"))?;

    decided(transaction, &request, ask.allowed, &format!("user:{by}")).await
  })
  .await?;

  Ok(StatusCode::NO_CONTENT)
}
