//! Relations (docs/accounts.md, 「Relations」): the one place every unit writes who owns, edits, views, belongs
//! to or administers an object it keeps, and asks whether a person or a unit holds such a relation. Each is a
//! sumida tuple on the deployment's `bmo_object` kind, the object named by its full `<service>/<kind>:<id>`; the
//! platform administrator's standing is sumida's own `admin` on `platform:root`, asked here and never written.
//! The subjects holding a relation on an object are listed, as a unit asks who to tell of something, and the objects
//! of one kind a subject holds a relation on, as a unit lists what a person reaches.
//! A person is checked as themselves, their role and every unit from their own up to their company, so a grant
//! to a unit reaches the people of the units below it.

use axum::Json;
use axum::Router;
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::{post, put};
use bmo_web_client::{
  Relation, RelationAnswer, RelationAnswers, RelationChecks, RelationObjects, RelationObjectsAsk,
  RelationSubjects, RelationSubjectsAsk,
};
use sea_orm::ConnectionTrait;
use sumida::api::authz::Authz;
use sumida::api::authz::subject::SubjectSet;
use sumida::api::authz::write::{SubjectKey, TupleFilter, TupleWrite};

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
/// The relations an object takes.
const RELATIONS: &[&str] = &["owner", "editor", "viewer", "member", ADMIN];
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
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Subject {
  User(i32),
  Unit(i32),
  /// The platform's own subject, `system:root`, which owns an object no person or unit owns.
  System,
}

/// What a relation is on.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Object {
  Platform,
  Kept(String),
}

/// One relation read off the wire.
struct Asked {
  subject: Subject,
  relation: &'static str,
  object: Object,
}

fn subject_in(text: &str) -> Result<Subject, Refusal> {
  let bad =
    || Refusal::bad(format!("`{text}` is no subject; one is `user:<id>`, `unit:<id>` or `system:root`"));
  let (kind, id) = text.split_once(':').ok_or_else(bad)?;

  if kind == "system" {
    return if id == "root" { Ok(Subject::System) } else { Err(bad()) };
  }

  let id: i32 = id.parse().map_err(|_| bad())?;

  match kind {
    "user" => Ok(Subject::User(id)),
    "unit" => Ok(Subject::Unit(id)),
    _ => Err(bad()),
  }
}

fn named(part: &str) -> bool {
  !part.is_empty()
    && part
      .bytes()
      .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_')
}

fn object_in(text: &str) -> Result<Object, Refusal> {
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
fn named_on(relation: &str, object: &Object) -> Result<&'static str, Refusal> {
  let name =
    RELATIONS.iter().copied().find(|name| *name == relation).ok_or_else(|| {
      Refusal::bad(format!("`{relation}` is no relation; one is {}", RELATIONS.join(", ")))
    })?;

  if *object == Object::Platform && name != ADMIN {
    return Err(Refusal::bad(format!("`{PLATFORM}` takes the relation `{ADMIN}` alone")));
  }

  Ok(name)
}

fn asked(relation: &Relation) -> Result<Asked, Refusal> {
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
    _ => &[ADMIN],
  }
}

/// The subjects holding a relation on an object, exactly those `holds` answers yes for: `user:<id>`, `unit:<id>` and
/// `system:root`, people first, each by number, as the tuples hold them, and for `admin`, `editor` and `viewer`
/// also every person administering it by standing, since administering is also editing and viewing. A unit stands
/// for its people and the people of the units below it, who are not spelled out. On `platform:root` it is every
/// platform administrator: a user holding sumida's `admin` on the root, or one its rules flag one by `users.is_admin`.
async fn holders<C: ConnectionTrait>(
  db: &C,
  relation: &'static str,
  object: &Object,
) -> Result<Vec<String>, Refusal> {
  let rows = match object {
    Object::Platform => all(db, PLATFORM_ADMINISTRATORS, vec![]).await?,
    Object::Kept(name) => {
      let relations: Vec<sea_orm::Value> = implying(relation).iter().map(|one| (*one).into()).collect();
      let places = (2..relations.len() + 2).map(|at| format!("${at}")).collect::<Vec<_>>().join(", ");
      let mut values = vec![sea_orm::Value::from(name.clone())];
      values.extend(relations);

      all(
        db,
        &format!(
          r#"SELECT DISTINCT
               CASE WHEN t."subject_type" = 'user' THEN 'user'
                    WHEN t."subject_type" = 'system' THEN 'system'
                    ELSE 'unit' END AS "kind",
               CASE WHEN t."subject_type" = 'system' THEN NULL ELSE t."subject_id"::int END AS "id"
             FROM "relation_tuples" t
             WHERE t."resource_type" = '{OBJECT}' AND t."resource_id" = $1 AND t."relation" IN ({places})
               AND ((t."subject_type" = 'user' AND t."subject_relation" = '')
                 OR (t."subject_type" = 'organization' AND t."subject_relation" = 'member')
                 OR (t."subject_type" = 'system' AND t."subject_relation" = '' AND t."subject_id" = 'root'))
               AND (t."subject_id" ~ '^[0-9]+$' OR (t."subject_type" = 'system' AND t."subject_id" = 'root'))
               AND (t."expires_at" IS NULL OR t."expires_at" > now())
             ORDER BY "kind" DESC, "id""#
        ),
        values,
      )
      .await?
    }
  };

  let mut users = std::collections::BTreeSet::new();
  let mut units = std::collections::BTreeSet::new();
  let mut system = false;

  for row in &rows {
    match row.try_get::<String>("", "kind")?.as_str() {
      "user" => {
        users.insert(row.try_get::<i32>("", "id")?);
      }
      "system" => system = true,
      _ => {
        units.insert(row.try_get::<i32>("", "id")?);
      }
    };
  }

  if let (ADMIN | "editor" | "viewer", Object::Kept(name)) = (relation, object) {
    users.extend(administrators_of(db, name).await?);
  }

  let mut listed: Vec<String> = users
    .into_iter()
    .map(|id| format!("user:{id}"))
    .chain(units.into_iter().map(|id| format!("unit:{id}")))
    .collect();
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

/// The tuple subjects a subject is checked as: a person as themselves, their role and every unit from their own up;
/// a unit as itself and every unit above it; the system as `system:root` alone. None for a person who does not
/// stand.
async fn subject_keys<C: ConnectionTrait>(db: &C, subject: Subject) -> Result<Vec<String>, Refusal> {
  match subject {
    Subject::System => Ok(vec!["system:root".to_owned()]),
    Subject::User(user) => {
      let row = one(
        db,
        r#"SELECT "role_id", "organization_id" FROM "users" WHERE "id" = $1"#,
        vec![user.into()],
      )
      .await?;
      let Some(row) = row else {
        return Ok(Vec::new());
      };
      let role: i32 = row.try_get("", "role_id")?;
      let unit: i32 = row.try_get("", "organization_id")?;
      let mut keys = vec![format!("user:{user}"), format!("role:{role}#member")];
      keys.extend(units_up(db, unit).await?);

      Ok(keys)
    }
    Subject::Unit(unit) => units_up(db, unit).await,
  }
}

/// What a subject is checked as, as `subject_keys` names it. A subject that does not stand is checked as nobody.
async fn subject_set<C: ConnectionTrait>(db: &C, subject: Subject) -> Result<SubjectSet, Refusal> {
  let keys = subject_keys(db, subject).await?;

  match subject {
    _ if keys.is_empty() => Ok(SubjectSet::anonymous()),
    Subject::User(user) => Ok(SubjectSet::from_parts(keys, vec![user])),
    Subject::Unit(_) | Subject::System => Ok(SubjectSet::from_parts(keys, Vec::new())),
  }
}

/// Whether one relation holds.
async fn holds<C: ConnectionTrait>(db: &C, asked: &Asked) -> Result<bool, Refusal> {
  let subject = subject_set(db, asked.subject).await?;

  if subject.is_empty() {
    return Ok(false);
  }

  match &asked.object {
    Object::Platform => match asked.subject {
      Subject::User(_) => Ok(Authz::is_superuser(&subject, db).await?),
      Subject::Unit(_) | Subject::System => Ok(false),
    },
    Object::Kept(object) => {
      let permission = format!("has_{}", asked.relation);

      if Authz::check_object(OBJECT, object, &permission, &subject, db).await? {
        return Ok(true);
      }

      match (asked.subject, asked.relation) {
        (Subject::User(user), "admin" | "editor" | "viewer") => heads_an_owner(db, user, object).await,
        _ => Ok(false),
      }
    }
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
/// every object of the kind for a platform administrator asked for administering, editing or viewing; otherwise the
/// objects whose tuples name the subject as `subject_keys` widens it under a relation implying the one asked, and for
/// a person asked for administering, editing or viewing, the objects an owner of which stands in a unit they head.
async fn objects_held<C: ConnectionTrait>(
  db: &C,
  subject: Subject,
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

  for row in rows {
    found.insert(row.try_get::<String>("", "object")?);
  }

  if let (true, Subject::User(user)) = (governing, subject) {
    found.extend(headed_objects(db, user, prefix).await?);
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
async fn subject_key<C: ConnectionTrait>(db: &C, subject: Subject) -> Result<SubjectKey, Refusal> {
  match subject {
    Subject::User(user) => {
      one(db, r#"SELECT 1 FROM "users" WHERE "id" = $1"#, vec![user.into()])
        .await?
        .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;

      Ok(SubjectKey::user(user))
    }
    Subject::Unit(unit) => {
      one(db, r#"SELECT 1 FROM "organizations" WHERE "id" = $1"#, vec![unit.into()])
        .await?
        .ok_or_else(|| Refusal::absent(format!("no unit {unit}")))?;

      Ok(SubjectKey::userset("organization", &unit.to_string(), "member"))
    }
    Subject::System => Ok(system_key()),
  }
}

/// The system's own subject, `system:root`.
fn system_key() -> SubjectKey {
  SubjectKey {
    ty: "system".to_owned(),
    id: "root".to_owned(),
    relation: String::new(),
  }
}

/// The object a write or a removal names; the platform administrator's standing is not given through it.
fn kept(asked: &Asked) -> Result<&str, Refusal> {
  match &asked.object {
    Object::Kept(object) => Ok(object),
    Object::Platform => Err(Refusal::forbidden(
      "the platform administrator's standing is given and taken by the account service's own accounts",
    )),
  }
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

  Ok(Json(objects_held(&service.db, subject, relation, &prefix).await?))
}

async fn check_route(State(service): State<Service>, Body(ask): Body<Relation>) -> Answer<RelationAnswer> {
  let asked = asked(&ask)?;

  Ok(Json(RelationAnswer {
    allowed: holds(&service.db, &asked).await?,
  }))
}

async fn checks_route(
  State(service): State<Service>,
  Body(ask): Body<RelationChecks>,
) -> Answer<RelationAnswers> {
  let asked = ask.checks.iter().map(asked).collect::<Result<Vec<_>, _>>()?;
  let mut allowed = Vec::with_capacity(asked.len());

  for one in &asked {
    allowed.push(holds(&service.db, one).await?);
  }

  Ok(Json(RelationAnswers { allowed }))
}

async fn write_route(
  State(service): State<Service>,
  Body(ask): Body<Relation>,
) -> Result<StatusCode, Refusal> {
  let asked = asked(&ask)?;
  let object = kept(&asked)?;
  if asked.subject == Subject::System && asked.relation != "owner" {
    return Err(Refusal::bad("`system:root` takes the relation `owner` alone"));
  }
  let subject = subject_key(&service.db, asked.subject).await?;

  Authz::write_unchecked(TupleWrite::new(OBJECT, object, asked.relation, subject), GIVER, &service.db)
    .await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn remove_route(
  State(service): State<Service>,
  Body(ask): Body<Relation>,
) -> Result<StatusCode, Refusal> {
  let asked = asked(&ask)?;
  let object = kept(&asked)?;
  let subject = match asked.subject {
    Subject::User(user) => SubjectKey::user(user),
    Subject::Unit(unit) => SubjectKey::userset("organization", &unit.to_string(), "member"),
    Subject::System => system_key(),
  };

  Authz::revoke_unchecked(
    TupleFilter::object(OBJECT, object).relations(&[asked.relation]).subject(subject),
    &service.db,
  )
  .await?;

  Ok(StatusCode::NO_CONTENT)
}
