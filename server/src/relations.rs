//! Relations (docs/accounts.md, 「Relations」): the one place every unit writes who owns, edits, views, belongs
//! to or administers an object it keeps, and asks whether a person or a unit holds such a relation. Each is a
//! sumida tuple on the deployment's `bmo_object` kind, the object named by its full `<service>/<kind>:<id>`; the
//! platform administrator's standing is sumida's own `admin` on `platform:root`, asked here and never written.
//! The subjects holding a relation on an object are listed, as a unit asks who to tell of something, and the objects
//! of one kind a subject holds a relation on, as a unit lists what a person reaches.
//! A person is checked as themselves, their role and every unit from their own up to their company, so a grant
//! to a unit reaches the people of the units below it.
//! A holder is also a service by its namespace, an object by its name, a link by its hash, every person signed in
//! (`user:*`) and everyone (`public:anyone`); an object `<service>/<kind>:*` stands for every object of its kind,
//! and `act_for` is the relation by which a service acts for the people of a kind. The last three and the kind-wide
//! objects are written by a service's declaration alone (`designed.rs`), not by a call at run time.

use std::collections::HashMap;

use axum::Json;
use axum::Router;
use axum::extract::{Extension, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{post, put};
use bmo_web_client::{
  Relation, RelationAnswer, RelationAnswers, RelationChecks, RelationObjects, RelationObjectsAsk,
  RelationSubjects, RelationSubjectsAsk,
};
use sea_orm::ConnectionTrait;
use sumida::api::authz::subject::SubjectSet;
use sumida::api::authz::write::{SubjectKey, TupleFilter, TupleWrite};
use sumida::api::authz::{Authz, AuthzError};

use crate::callers::Caller;
use crate::routes::{Answer, Body};
use crate::units::{HEAD_GRANT, UNIT};
use crate::{Refusal, Service, all, one};

/// The kind another unit's object is in the deployment's rules.
pub const OBJECT: &str = "bmo_object";
/// The object the platform administrator's standing is held on, and its relation.
const PLATFORM: &str = "platform:root";
const ADMIN: &str = "admin";
/// Every platform administrator, as `"kind"` and `"id"`: a user holding sumida's `admin` on the root, or one its
/// rules flag one by `users.is_admin`. That flag is no default: it is an explicit grant an administrator sets on the
/// user's row, and no road of this service writes it.
const PLATFORM_ADMINISTRATORS: &str = r#"SELECT 'user' AS "kind", u."id" FROM "users" u
   WHERE u."is_admin"
      OR EXISTS (SELECT 1 FROM "relation_tuples" t
                 WHERE t."resource_type" = 'platform' AND t."resource_id" = 'root' AND t."relation" = 'admin'
                   AND t."subject_type" = 'user' AND t."subject_relation" = ''
                   AND t."subject_id" = u."id"::text
                   AND (t."expires_at" IS NULL OR t."expires_at" > now()))
   ORDER BY u."id""#;
const ACT_FOR: &str = "act_for";
/// The relations an object takes.
const RELATIONS: &[&str] = &["owner", "editor", "viewer", "member", ADMIN, ACT_FOR];
/// The relations an object standing for every object of a kind takes.
pub(crate) const KIND_WIDE_RELATIONS: &[&str] = &["viewer", "editor", "member", ACT_FOR];
/// The tuple subjects of everyone, and of every person signed in.
const PUBLIC_KEY: &str = "bmo_public:anyone";
const SIGNED_IN_KEY: &str = "bmo_signed_in:any";
const SERVICE_TYPE: &str = "bmo_service";
const ANY_SERVICE_KEY: &str = "bmo_any_service:any";
const LINK_TYPE: &str = "bmo_link";
/// The longest object name taken.
const LONGEST: usize = 512;
/// What a tuple written here records as its giver: the units calling with the service's token, which the call
/// does not tell apart.
const GIVER: &str = "relations";

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/relations/check", post(check_route))
    .route("/relations/checks", post(checks_route))
    .route("/relations/subjects", post(subjects_route))
    .route("/relations/objects", post(objects_route))
    .route("/relations", put(write_route).delete(remove_route))
}

/// Who a relation names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Subject {
  User(i32),
  Unit(i32),
  /// The platform's own subject, `system:root`, which owns an object no person or unit owns.
  System,
  /// A unit that calls under its own key, `service:<namespace>`.
  Service(String),
  /// Every unit that calls under its own key, `service:*`.
  AnyService,
  /// Everyone, `public:anyone`.
  Public,
  /// Every person, `user:*`: a unit, a service and the system are no person.
  SignedIn,
  /// A bearer link by the hash its unit keeps, `link:<sha256 in lowercase hex>`.
  Link(String),
  /// Another object, by its full name `<service>/<kind>:<id>`, or every one of its kind by `<service>/<kind>:*`.
  Object(String),
}

/// What a relation is on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Object {
  Platform,
  Kept(String),
}

/// One relation read off the wire.
pub(crate) struct Asked {
  pub(crate) subject: Subject,
  pub(crate) relation: &'static str,
  pub(crate) object: Object,
}

pub(crate) fn subject_in(text: &str) -> Result<Subject, Refusal> {
  let bad = || {
    Refusal::bad(format!(
      "`{text}` is no subject; one is `user:<id>`, `unit:<id>`, `system:root`, `service:<namespace>`, `service:*`, \
       `link:<sha256>`, `user:*`, `public:anyone` or an object `<service>/<kind>:<id>`"
    ))
  };
  let (kind, id) = text.split_once(':').ok_or_else(bad)?;

  match (kind, id) {
    ("system", "root") => return Ok(Subject::System),
    ("public", "anyone") => return Ok(Subject::Public),
    ("user", "*") => return Ok(Subject::SignedIn),
    ("service", "*") => return Ok(Subject::AnyService),
    ("service", id) if named(id) => return Ok(Subject::Service(id.to_owned())),
    ("link", id) if is_hash(id) => return Ok(Subject::Link(id.to_owned())),
    _ => {}
  }

  if kind.contains('/') {
    return match object_in(text)? {
      Object::Kept(name) => Ok(Subject::Object(name)),
      Object::Platform => Err(bad()),
    };
  }

  match (kind, id.parse::<i32>()) {
    ("user", Ok(id)) => Ok(Subject::User(id)),
    ("unit", Ok(id)) => Ok(Subject::Unit(id)),
    _ => Err(bad()),
  }
}

/// A SHA-256 as 64 lowercase hex digits.
fn is_hash(text: &str) -> bool {
  text.len() == 64 && text.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

pub(crate) fn named(part: &str) -> bool {
  !part.is_empty()
    && part
      .bytes()
      .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_')
}

pub(crate) fn object_in(text: &str) -> Result<Object, Refusal> {
  if text == PLATFORM {
    return Ok(Object::Platform);
  }

  let bad =
    || Refusal::bad(format!("`{text}` is no object; one is `<service>/<kind>:<id>` or `{PLATFORM}`"));
  let (name, id) = text.split_once(':').ok_or_else(bad)?;
  let (service, kind) = name.split_once('/').ok_or_else(bad)?;

  if !named(service)
    || !named(kind)
    || id.is_empty()
    || text.len() > LONGEST
    || text.chars().any(char::is_control)
  {
    return Err(bad());
  }

  Ok(Object::Kept(text.to_owned()))
}

/// The kind of another unit's objects, `<service>/<kind>`, as the prefix its objects' names begin with.
fn kind_in(text: &str) -> Result<String, Refusal> {
  let bad = || Refusal::bad(format!("`{text}` is no kind; one is `<service>/<kind>`"));
  let (service, kind) = text.split_once('/').ok_or_else(bad)?;

  if !named(service) || !named(kind) {
    return Err(bad());
  }

  Ok(format!("{text}:"))
}

/// A relation's name on an object, of those the object takes.
pub(crate) fn named_on(relation: &str, object: &Object) -> Result<&'static str, Refusal> {
  let name =
    RELATIONS.iter().copied().find(|name| *name == relation).ok_or_else(|| {
      Refusal::bad(format!("`{relation}` is no relation; one is {}", RELATIONS.join(", ")))
    })?;

  if *object == Object::Platform && name != ADMIN {
    return Err(Refusal::bad(format!("`{PLATFORM}` takes the relation `{ADMIN}` alone")));
  }

  Ok(name)
}

pub(crate) fn asked(relation: &Relation) -> Result<Asked, Refusal> {
  let subject = subject_in(&relation.subject)?;
  let object = object_in(&relation.object)?;

  Ok(Asked {
    subject,
    relation: named_on(&relation.relation, &object)?,
    object,
  })
}

/// The relations whose holder holds `relation` on another unit's object: itself, and owning and administering for
/// editing and viewing, editing for viewing, as the rules' permissions read.
fn implying(relation: &'static str) -> &'static [&'static str] {
  match relation {
    "viewer" => &["viewer", "editor", "owner", ADMIN],
    "editor" => &["editor", "owner", ADMIN],
    "owner" => &["owner"],
    "member" => &["member"],
    ACT_FOR => &[ACT_FOR],
    _ => &[ADMIN],
  }
}

/// The object standing for every object of the kind of `object`, none for one that already does.
fn kind_wide(object: &str) -> Option<String> {
  let (kind, id) = object.split_once(':')?;

  (id != "*").then(|| format!("{kind}:*"))
}

/// The subjects holding a relation on an object, exactly those `holds` answers yes for, each as it is written:
/// people first, each by number, then units, services, objects, links, `user:*`, `public:anyone` and `system:root`,
/// and for `admin`, `editor` and `viewer` also every person administering it by standing, since administering is
/// also editing and viewing. What is given to every object of the object's kind is listed with its own. A unit
/// stands for its people and the people of the units below it, who are not spelled out; `user:*` and
/// `public:anyone` stand for everyone they hold for. On `platform:root` it is every platform administrator: a user
/// holding sumida's `admin` on the root, or one its rules flag one by `users.is_admin`.
async fn holders<C: ConnectionTrait>(
  db: &C,
  relation: &'static str,
  object: &Object,
) -> Result<Vec<String>, Refusal> {
  let mut users = std::collections::BTreeSet::new();
  let mut units = std::collections::BTreeSet::new();
  let mut services = std::collections::BTreeSet::new();
  let mut objects = std::collections::BTreeSet::new();
  let mut links = std::collections::BTreeSet::new();
  let (mut every_service, mut signed_in, mut public, mut system) = (false, false, false, false);

  match object {
    Object::Platform => {
      for row in all(db, PLATFORM_ADMINISTRATORS, vec![]).await? {
        users.insert(row.try_get::<i32>("", "id")?);
      }
    }
    Object::Kept(name) => {
      let mut values: Vec<sea_orm::Value> = vec![name.clone().into()];
      let wide = kind_wide(name);
      let objects_at = match &wide {
        Some(wide) => {
          values.push(wide.clone().into());
          "$1, $2"
        }
        None => "$1",
      };
      let first = values.len() + 1;
      let relations = implying(relation);
      let places = (first..first + relations.len())
        .map(|at| format!("${at}"))
        .collect::<Vec<_>>()
        .join(", ");
      values.extend(relations.iter().map(|one| sea_orm::Value::from(*one)));

      let rows = all(
        db,
        &format!(
          r#"SELECT DISTINCT t."subject_type", t."subject_id", t."subject_relation"
             FROM "relation_tuples" t
             WHERE t."resource_type" = '{OBJECT}' AND t."resource_id" IN ({objects_at})
               AND t."relation" IN ({places})
               AND (t."expires_at" IS NULL OR t."expires_at" > now())"#
        ),
        values,
      )
      .await?;

      for row in &rows {
        let kind: String = row.try_get("", "subject_type")?;
        let id: String = row.try_get("", "subject_id")?;
        let within: String = row.try_get("", "subject_relation")?;

        match (kind.as_str(), within.as_str()) {
          ("user", "") => users.extend(id.parse::<i32>()),
          ("organization", "member") => units.extend(id.parse::<i32>()),
          (SERVICE_TYPE, "") => {
            services.insert(id);
          }
          (OBJECT, "") => {
            objects.insert(id);
          }
          (LINK_TYPE, "") => {
            links.insert(id);
          }
          ("bmo_any_service", "") => every_service = true,
          ("bmo_signed_in", "") => signed_in = true,
          ("bmo_public", "") => public = true,
          ("system", "") => system = id == "root",
          _ => {}
        }
      }
    }
  }

  if let (ADMIN | "editor" | "viewer", Object::Kept(name)) = (relation, object) {
    users.extend(administrators_of(db, name).await?);
  }

  let mut listed: Vec<String> = users
    .into_iter()
    .map(|id| format!("user:{id}"))
    .chain(units.into_iter().map(|id| format!("unit:{id}")))
    .chain(services.into_iter().map(|id| format!("service:{id}")))
    .chain(every_service.then(|| "service:*".to_owned()))
    .chain(objects)
    .chain(links.into_iter().map(|hash| format!("link:{hash}")))
    .collect();
  if signed_in {
    listed.push("user:*".to_owned());
  }
  if public {
    listed.push("public:anyone".to_owned());
  }
  if system {
    listed.push("system:root".to_owned());
  }

  Ok(listed)
}

/// The people administering an object beyond its own `admin` tuples: every platform administrator, and every head
/// of a unit one of its owners stands in or of a unit above it.
async fn administrators_of<C: ConnectionTrait>(db: &C, object: &str) -> Result<Vec<i32>, Refusal> {
  let units: Vec<sea_orm::Value> = owner_units(db, object).await?.into_iter().map(Into::into).collect();
  let mut found = Vec::new();

  for row in all(db, PLATFORM_ADMINISTRATORS, vec![]).await? {
    found.push(row.try_get::<i32>("", "id")?);
  }

  if units.is_empty() {
    return Ok(found);
  }

  let places = (1..=units.len()).map(|at| format!("${at}")).collect::<Vec<_>>().join(", ");
  let rows = all(
    db,
    &format!(
      r#"SELECT DISTINCT t."subject_id"::int AS "id" FROM "relation_tuples" t
           JOIN "org_closure" c ON t."resource_id" = c."ancestor_id"::text
         WHERE t."resource_type" = '{UNIT}' AND t."relation" = '{HEAD_GRANT}'
           AND t."subject_type" = 'user' AND t."subject_relation" = '' AND t."subject_id" ~ '^[0-9]+$'
           AND (t."expires_at" IS NULL OR t."expires_at" > now())
           AND c."descendant_id" IN ({places})"#
    ),
    units,
  )
  .await?;

  for row in rows {
    found.push(row.try_get::<i32>("", "id")?);
  }

  Ok(found)
}

/// The units from one up to its company, the unit itself among them; empty where there is no such unit.
async fn units_up<C: ConnectionTrait>(db: &C, unit: i32) -> Result<Vec<String>, Refusal> {
  let rows = all(
    db,
    r#"SELECT "ancestor_id" FROM "org_closure" WHERE "descendant_id" = $1"#,
    vec![unit.into()],
  )
  .await?;

  rows
    .iter()
    .map(|row| Ok(format!("organization:{}#member", row.try_get::<i32>("", "ancestor_id")?)))
    .collect()
}

/// The tuple subjects a subject is checked as: a person as themselves, their role, every unit from their own up and
/// every person signed in; a unit as itself and every unit above it; the system as `system:root`; a service, a link
/// and an object as themselves, an object also as every object of its kind; and each of them also as everyone. None
/// for a person or a unit who does not stand.
async fn subject_keys<C: ConnectionTrait>(db: &C, subject: &Subject) -> Result<Vec<String>, Refusal> {
  let mut keys = match subject {
    Subject::System => vec!["system:root".to_owned()],
    Subject::User(user) => {
      let row = one(
        db,
        r#"SELECT "role_id", "organization_id" FROM "users" WHERE "id" = $1"#,
        vec![(*user).into()],
      )
      .await?;
      let Some(row) = row else {
        return Ok(Vec::new());
      };
      let role: i32 = row.try_get("", "role_id")?;
      let unit: i32 = row.try_get("", "organization_id")?;
      let mut keys = vec![format!("user:{user}"), format!("role:{role}#member"), SIGNED_IN_KEY.to_owned()];
      keys.extend(units_up(db, unit).await?);

      keys
    }
    Subject::Unit(unit) => {
      let keys = units_up(db, *unit).await?;

      if keys.is_empty() {
        return Ok(keys);
      }

      keys
    }
    Subject::Service(namespace) => {
      vec![format!("{SERVICE_TYPE}:{namespace}"), ANY_SERVICE_KEY.to_owned()]
    }
    Subject::AnyService => vec![ANY_SERVICE_KEY.to_owned()],
    Subject::Public => Vec::new(),
    Subject::SignedIn => vec![SIGNED_IN_KEY.to_owned()],
    Subject::Link(hash) => vec![format!("{LINK_TYPE}:{hash}")],
    Subject::Object(name) => {
      let mut keys = vec![format!("{OBJECT}:{name}")];
      keys.extend(kind_wide(name).map(|wide| format!("{OBJECT}:{wide}")));

      keys
    }
  };

  keys.push(PUBLIC_KEY.to_owned());

  Ok(keys)
}

/// What a subject is checked as, as `subject_keys` names it. A subject that does not stand is checked as nobody.
async fn subject_set<C: ConnectionTrait>(db: &C, subject: &Subject) -> Result<SubjectSet, Refusal> {
  let keys = subject_keys(db, subject).await?;

  match subject {
    _ if keys.is_empty() => Ok(SubjectSet::anonymous()),
    Subject::User(user) => Ok(SubjectSet::from_parts(keys, vec![*user])),
    _ => Ok(SubjectSet::from_parts(keys, Vec::new())),
  }
}

/// Whether one relation holds, on the object itself or on every object of its kind.
pub(crate) async fn holds<C: ConnectionTrait>(db: &C, asked: &Asked) -> Result<bool, Refusal> {
  let subject = subject_set(db, &asked.subject).await?;

  if subject.is_empty() {
    return Ok(false);
  }

  match &asked.object {
    Object::Platform => match asked.subject {
      Subject::User(_) => Ok(Authz::is_superuser(&subject, db).await?),
      _ => Ok(false),
    },
    Object::Kept(object) => {
      let permission = format!("has_{}", asked.relation);

      if Authz::check_object(OBJECT, object, &permission, &subject, db).await? {
        return Ok(true);
      }

      if let Some(wide) = kind_wide(object)
        && Authz::check_object(OBJECT, &wide, &permission, &subject, db).await?
      {
        return Ok(true);
      }

      match (&asked.subject, asked.relation) {
        (Subject::User(user), "admin" | "editor" | "viewer") => heads_an_owner(db, *user, object).await,
        _ => Ok(false),
      }
    }
  }
}

/// Refused where the call names a person in `Owner-Key` who holds no `viewer` on `object`; a call naming no person is
/// a unit's own, judged as it was admitted.
pub(crate) async fn read_by_named_person<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  object: &str,
) -> Result<(), Refusal> {
  let Some(user) = crate::readers::actor(headers) else {
    return Ok(());
  };
  let asked = Asked {
    subject: Subject::User(user),
    relation: "viewer",
    object: Object::Kept(object.to_owned()),
  };

  if holds(db, &asked).await? {
    Ok(())
  } else {
    Err(Refusal::forbidden(format!(
      "the person `Owner-Key` names holds no `viewer` on `{object}`"
    )))
  }
}

/// The units an object's owners stand in: a person owner's own unit, and a unit owner itself.
async fn owner_units<C: ConnectionTrait>(db: &C, object: &str) -> Result<Vec<i32>, Refusal> {
  let rows = all(
    db,
    &format!(
      r#"SELECT DISTINCT u."organization_id" AS "unit" FROM "relation_tuples" t
           JOIN "users" u ON t."subject_type" = 'user' AND t."subject_relation" = ''
             AND t."subject_id" ~ '^[0-9]+$' AND u."id" = t."subject_id"::int
         WHERE t."resource_type" = '{OBJECT}' AND t."resource_id" = $1 AND t."relation" = 'owner'
           AND (t."expires_at" IS NULL OR t."expires_at" > now())
         UNION
         SELECT DISTINCT o."id" AS "unit" FROM "relation_tuples" t
           JOIN "organizations" o ON t."subject_type" = 'organization' AND t."subject_relation" = 'member'
             AND t."subject_id" ~ '^[0-9]+$' AND o."id" = t."subject_id"::int
         WHERE t."resource_type" = '{OBJECT}' AND t."resource_id" = $1 AND t."relation" = 'owner'
           AND (t."expires_at" IS NULL OR t."expires_at" > now())"#
    ),
    vec![object.into()],
  )
  .await?;

  rows.iter().map(|row| Ok(row.try_get::<i32>("", "unit")?)).collect()
}

/// Whether the person heads the unit one of the object's owners stands in, or a unit above it, by sumida's `manage`,
/// which reaches every unit below a headed one: such a head administers the object.
async fn heads_an_owner<C: ConnectionTrait>(db: &C, user: i32, object: &str) -> Result<bool, Refusal> {
  for unit in owner_units(db, object).await? {
    if crate::units::heads(db, user, unit).await? {
      return Ok(true);
    }
  }

  Ok(false)
}

/// The objects of one kind, named by `prefix`, a subject holds a relation on, exactly those `holds` answers yes for:
/// every object of the kind for a platform administrator asked for administering, editing or viewing, and for a
/// subject holding the relation on the object standing for every object of the kind; otherwise the objects whose
/// tuples name the subject as `subject_keys` widens it under a relation implying the one asked, and for a person
/// asked for administering, editing or viewing, the objects an owner of which stands in a unit they head.
async fn objects_held<C: ConnectionTrait>(
  db: &C,
  subject: &Subject,
  relation: &'static str,
  prefix: &str,
) -> Result<RelationObjects, Refusal> {
  let keys = subject_keys(db, subject).await?;
  let mut found = std::collections::BTreeSet::new();

  if keys.is_empty() {
    return Ok(RelationObjects {
      every: false,
      objects: Vec::new(),
    });
  }

  let governing = matches!((subject, relation), (Subject::User(_), ADMIN | "editor" | "viewer"));

  if governing && Authz::is_superuser(&subject_set(db, subject).await?, db).await? {
    return Ok(RelationObjects {
      every: true,
      objects: Vec::new(),
    });
  }

  let relations = implying(relation);
  let mut values: Vec<sea_orm::Value> = vec![prefix.into()];
  let relation_places =
    (0..relations.len()).map(|at| format!("${}", values.len() + at + 1)).collect::<Vec<_>>();
  values.extend(relations.iter().map(|one| sea_orm::Value::from(*one)));
  let key_places = (0..keys.len()).map(|at| format!("${}", values.len() + at + 1)).collect::<Vec<_>>();
  values.extend(keys.iter().map(|key| sea_orm::Value::from(key.clone())));

  let rows = all(
    db,
    &format!(
      r#"SELECT DISTINCT t."resource_id" AS "object" FROM "relation_tuples" t
         WHERE t."resource_type" = '{OBJECT}' AND starts_with(t."resource_id", $1)
           AND t."relation" IN ({})
           AND t."subject_type" || ':' || t."subject_id"
               || CASE WHEN t."subject_relation" = '' THEN '' ELSE '#' || t."subject_relation" END IN ({})
           AND (t."expires_at" IS NULL OR t."expires_at" > now())"#,
      relation_places.join(", "),
      key_places.join(", ")
    ),
    values,
  )
  .await?;
  let wide = format!("{prefix}*");

  for row in rows {
    let object: String = row.try_get("", "object")?;

    if object == wide {
      return Ok(RelationObjects {
        every: true,
        objects: Vec::new(),
      });
    }

    found.insert(object);
  }

  if let (true, Subject::User(user)) = (governing, subject) {
    found.extend(headed_objects(db, *user, prefix).await?);
  }

  Ok(RelationObjects {
    every: false,
    objects: found.into_iter().collect(),
  })
}

/// The objects of one kind, named by `prefix`, an owner of which stands in a unit the person heads, or under one:
/// those `heads_an_owner` answers yes for. Each owner's unit is asked once.
async fn headed_objects<C: ConnectionTrait>(
  db: &C,
  user: i32,
  prefix: &str,
) -> Result<Vec<String>, Refusal> {
  let rows = all(
    db,
    &format!(
      r#"SELECT t."resource_id" AS "object", u."organization_id" AS "unit" FROM "relation_tuples" t
           JOIN "users" u ON t."subject_type" = 'user' AND t."subject_relation" = ''
             AND t."subject_id" ~ '^[0-9]+$' AND u."id" = t."subject_id"::int
         WHERE t."resource_type" = '{OBJECT}' AND starts_with(t."resource_id", $1) AND t."relation" = 'owner'
           AND (t."expires_at" IS NULL OR t."expires_at" > now())
         UNION
         SELECT t."resource_id" AS "object", o."id" AS "unit" FROM "relation_tuples" t
           JOIN "organizations" o ON t."subject_type" = 'organization' AND t."subject_relation" = 'member'
             AND t."subject_id" ~ '^[0-9]+$' AND o."id" = t."subject_id"::int
         WHERE t."resource_type" = '{OBJECT}' AND starts_with(t."resource_id", $1) AND t."relation" = 'owner'
           AND (t."expires_at" IS NULL OR t."expires_at" > now())"#
    ),
    vec![prefix.into()],
  )
  .await?;
  let mut headed = std::collections::HashMap::new();
  let mut found = Vec::new();

  for row in rows {
    let unit: i32 = row.try_get("", "unit")?;
    let heads = match headed.get(&unit) {
      Some(heads) => *heads,
      None => {
        let heads = crate::units::heads(db, user, unit).await?;
        headed.insert(unit, heads);
        heads
      }
    };

    if heads {
      found.push(row.try_get::<String>("", "object")?);
    }
  }

  Ok(found)
}

/// The tuple subject a write names, where it stands.
pub(crate) async fn subject_key<C: ConnectionTrait>(
  db: &C,
  subject: &Subject,
) -> Result<SubjectKey, Refusal> {
  match subject {
    Subject::User(user) => {
      one(db, r#"SELECT 1 FROM "users" WHERE "id" = $1"#, vec![(*user).into()])
        .await?
        .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;
    }
    Subject::Unit(unit) => {
      one(db, r#"SELECT 1 FROM "organizations" WHERE "id" = $1"#, vec![(*unit).into()])
        .await?
        .ok_or_else(|| Refusal::absent(format!("no unit {unit}")))?;
    }
    _ => {}
  }

  Ok(key_of(subject))
}

/// The tuple subject a subject is written as.
pub(crate) fn key_of(subject: &Subject) -> SubjectKey {
  match subject {
    Subject::User(user) => SubjectKey::user(*user),
    Subject::Unit(unit) => SubjectKey::userset("organization", &unit.to_string(), "member"),
    Subject::System => SubjectKey {
      ty: "system".to_owned(),
      id: "root".to_owned(),
      relation: String::new(),
    },
    Subject::Service(namespace) => SubjectKey::userset(SERVICE_TYPE, namespace, ""),
    Subject::AnyService => SubjectKey::userset("bmo_any_service", "any", ""),
    Subject::Public => SubjectKey::userset("bmo_public", "anyone", ""),
    Subject::SignedIn => SubjectKey::userset("bmo_signed_in", "any", ""),
    Subject::Link(hash) => SubjectKey::userset(LINK_TYPE, hash, ""),
    Subject::Object(name) => SubjectKey::userset(OBJECT, name, ""),
  }
}

/// The object a write or a removal names; the platform administrator's standing is not given through it.
pub(crate) fn kept(asked: &Asked) -> Result<&str, Refusal> {
  match &asked.object {
    Object::Kept(object) => Ok(object),
    Object::Platform => Err(Refusal::forbidden(
      "the platform administrator's standing is given and taken by the account service's own accounts",
    )),
  }
}

/// Whether a name is an object standing for every object of a kind.
pub(crate) fn kind_wide_object(object: &str) -> bool {
  object.ends_with(":*")
}

/// What a call may write at run time: no object standing for a whole kind, and no `user:*`, `service:*` or
/// `public:anyone`, which a service's declaration alone gives.
fn written_at_run_time(asked: &Asked, object: &str) -> Result<(), Refusal> {
  if object.ends_with(":?") {
    return Err(Refusal::bad("an object ending `:?` is a declaration's, which opens it to request"));
  }

  if kind_wide_object(object)
    || matches!(asked.subject, Subject::SignedIn | Subject::Public | Subject::AnyService)
  {
    return Err(Refusal::bad(
      "an object standing for every object of a kind, `user:*`, `service:*` and `public:anyone` are given by a \
       service's declaration (`PUT /relations/designed`), never by a write",
    ));
  }

  Ok(())
}

/// Whether the object stands in the namespace of the service the call's key names, where it names one; a call with no
/// key is admitted as before.
fn within_caller(caller: &Caller, object: &str) -> Result<(), Refusal> {
  match &caller.0 {
    Some(namespace) if !object.starts_with(&format!("{namespace}/")) => Err(Refusal::forbidden(format!(
      "the key is `{namespace}`'s, which writes relations on objects named `{namespace}/…` alone"
    ))),
    _ => Ok(()),
  }
}

/// A refusal of a tuple the rules do not take as the caller's mistake, which is not the service's fault.
pub(crate) fn refused_write(error: AuthzError) -> Refusal {
  match error {
    AuthzError::Schema(_) | AuthzError::UnknownRelation { .. } | AuthzError::NotCompilable(_) => {
      Refusal::bad(error.to_string())
    }
    other => other.into(),
  }
}

/// A tuple's expiry, from epoch milliseconds.
fn expiry(milliseconds: i64) -> Result<chrono::DateTime<chrono::Utc>, Refusal> {
  chrono::DateTime::from_timestamp_millis(milliseconds)
    .ok_or_else(|| Refusal::bad(format!("`expiresAt` {milliseconds} is no moment")))
}

async fn subjects_route(
  State(service): State<Service>,
  Body(ask): Body<RelationSubjectsAsk>,
) -> Answer<RelationSubjects> {
  let object = object_in(&ask.object)?;
  let relation = named_on(&ask.relation, &object)?;

  Ok(Json(RelationSubjects {
    subjects: holders(&service.db, relation, &object).await?,
  }))
}

async fn objects_route(
  State(service): State<Service>,
  Body(ask): Body<RelationObjectsAsk>,
) -> Answer<RelationObjects> {
  let subject = subject_in(&ask.subject)?;
  let prefix = kind_in(&ask.kind)?;
  let relation = named_on(&ask.relation, &Object::Kept(prefix.clone()))?;

  Ok(Json(objects_held(&service.db, &subject, relation, &prefix).await?))
}

async fn check_route(State(service): State<Service>, Body(ask): Body<Relation>) -> Answer<RelationAnswer> {
  let asked = asked(&ask)?;

  Ok(Json(RelationAnswer {
    allowed: holds(&service.db, &asked).await?,
  }))
}

/// Checks alike in subject, relation and kind are answered from one `objects_held` listing, a lone one by `holds`.
async fn checks_route(
  State(service): State<Service>,
  Body(ask): Body<RelationChecks>,
) -> Answer<RelationAnswers> {
  let asked = ask.checks.iter().map(asked).collect::<Result<Vec<_>, _>>()?;
  let mut allowed = vec![false; asked.len()];
  let mut alike = HashMap::<_, Vec<(usize, &str)>>::new();

  for (at, (wire, one)) in ask.checks.iter().zip(&asked).enumerate() {
    match &one.object {
      Object::Platform => allowed[at] = holds(&service.db, one).await?,
      Object::Kept(object) => {
        let kind = object.split_inclusive(':').next().unwrap_or(object);
        alike
          .entry((wire.subject.as_str(), one.relation, kind))
          .or_default()
          .push((at, object.as_str()));
      }
    }
  }

  for ((_, relation, kind), members) in alike {
    let first = &asked[members[0].0];

    if members.len() == 1 {
      allowed[members[0].0] = holds(&service.db, first).await?;
      continue;
    }

    let held = objects_held(&service.db, &first.subject, relation, kind).await?;

    for (at, object) in members {
      allowed[at] = held.every || held.objects.binary_search_by(|one| one.as_str().cmp(object)).is_ok();
    }
  }

  Ok(Json(RelationAnswers { allowed }))
}

async fn write_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Body(ask): Body<Relation>,
) -> Result<StatusCode, Refusal> {
  let asked = asked(&ask)?;
  let object = kept(&asked)?;
  written_at_run_time(&asked, object)?;
  within_caller(&caller, object)?;
  let subject = subject_key(&service.db, &asked.subject).await?;
  let mut write = TupleWrite::new(OBJECT, object, asked.relation, subject);

  if let Some(at) = ask.expires_at {
    write = write.expiring(expiry(at)?);
  }

  Authz::write_unchecked(write, GIVER, &service.db).await.map_err(refused_write)?;

  Ok(StatusCode::NO_CONTENT)
}

async fn remove_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Body(ask): Body<Relation>,
) -> Result<StatusCode, Refusal> {
  let asked = asked(&ask)?;
  let object = kept(&asked)?;
  written_at_run_time(&asked, object)?;
  within_caller(&caller, object)?;

  Authz::revoke_unchecked(
    TupleFilter::object(OBJECT, object)
      .relations(&[asked.relation])
      .subject(key_of(&asked.subject)),
    &service.db,
  )
  .await?;

  Ok(StatusCode::NO_CONTENT)
}
