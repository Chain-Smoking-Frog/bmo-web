//! Tree editing by a unit's heads (docs/accounts.md, 「Companies and organisation units」; docs/boundary.md,
//! 「Organisation units」): a unit is open to tree editing where the head of the unit above it, or the platform
//! administrator, opened it, and a head of an open unit makes, changes, moves and deletes the units under it. The
//! administrator edits everywhere where the call names `Owner-Role: administrator`.

use std::collections::HashMap;

use axum::Json;
use axum::Router;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, put};
use bmo_web_client::{TreeEditAsk, UnitChange, UnitTree, UnitTreeRow};
use sea_orm::ConnectionTrait;
use serde::Deserialize;

use crate::readers::{Reader, actor, reader};
use crate::routes::{Answer, Body};
use crate::units::{administrator, path_of, unit_in};
use crate::{Refusal, Service, all, now_ms, one, run, unit_pictures};

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/units/tree", get(tree_route))
    .route("/units/{unit}/tree-edit", put(tree_edit_route))
}

/// Who edits the tree: the platform administrator, with the user the call names where it names one, or a reader
/// judged as a head.
pub enum Editor {
  Administrator(Option<i32>),
  Head(Reader),
}

impl Editor {
  /// The user the call is made for, where it names one.
  pub fn user(&self) -> Option<i32> {
    match self {
      Editor::Administrator(user) => *user,
      Editor::Head(reader) => Some(reader.user),
    }
  }
}

/// The editor a call is made for: the administrator where it names `Owner-Role: administrator`, as the organisation's
/// writes have always read it; a head otherwise, a platform administrator calling in another role counting a head of
/// every unit of his own company as the organisation's reads count him.
pub async fn editor<C: ConnectionTrait>(db: &C, headers: &HeaderMap) -> Result<Editor, Refusal> {
  if administrator(headers).is_ok() {
    return Ok(Editor::Administrator(actor(headers)));
  }

  Ok(Editor::Head(reader(db, headers).await?))
}

fn unit_number(asked: i64) -> Result<i32, Refusal> {
  i32::try_from(asked).map_err(|_| Refusal::bad(format!("{asked} is no unit's number")))
}

/// The parent of a unit that stands, none for a company; 404 where the unit does not stand.
async fn parent_of<C: ConnectionTrait>(db: &C, unit: i32) -> Result<Option<i32>, Refusal> {
  Ok(
    one(
      db,
      r#"SELECT "parent_id" FROM "organizations" WHERE "id" = $1::bigint"#,
      vec![unit.into()],
    )
    .await?
    .ok_or_else(|| Refusal::absent(format!("no unit {unit}")))?
    .try_get("", "parent_id")?,
  )
}

/// Whether a unit is open to tree editing by its own heads.
pub async fn is_open<C: ConnectionTrait>(db: &C, unit: i32) -> Result<bool, Refusal> {
  Ok(
    one(db, r#"SELECT 1 FROM "unit_tree_edits" WHERE "unit_id" = $1"#, vec![unit.into()])
      .await?
      .is_some(),
  )
}

/// The units on a unit's path, from its company down, the unit itself among them where `itself` asks for it, that
/// are editing roots for the reader: open, and headed by the reader as the organisation's reads count a head. 404
/// where the unit does not stand.
async fn roots_on_path<C: ConnectionTrait>(
  db: &C,
  reader: &Reader,
  unit: i32,
  itself: bool,
) -> Result<Vec<i32>, Refusal> {
  let mut path = path_of(db, unit).await?;

  if path.is_empty() {
    return Err(Refusal::absent(format!("no unit {unit}")));
  }

  if !itself {
    path.pop();
  }

  let mut roots = vec![];

  for above in path {
    let above = unit_number(above.id)?;

    if is_open(db, above).await? && reader.heads(db, above).await? {
      roots.push(above);
    }
  }

  Ok(roots)
}

/// Whether the reader edits a unit itself — renames it, changes its attributes, deletes it: an editing root stands
/// strictly above it. 404 where the unit does not stand.
pub async fn head_edits<C: ConnectionTrait>(db: &C, reader: &Reader, unit: i32) -> Result<bool, Refusal> {
  Ok(!roots_on_path(db, reader, unit, false).await?.is_empty())
}

/// Whether the editor may make a unit under `parent`, or a company where none is named: the administrator anywhere,
/// a head under a parent at or below one of their editing roots.
pub async fn may_make<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  parent: Option<i64>,
) -> Result<(), Refusal> {
  let Editor::Head(reader) = editor(db, headers).await? else {
    return Ok(());
  };
  let Some(parent) = parent else {
    return Err(Refusal::forbidden("a company is made by the platform administrator alone"));
  };

  if roots_on_path(db, &reader, unit_number(parent)?, true).await?.is_empty() {
    return Err(Refusal::forbidden(
      "a unit is made by a head under a unit the head above opened to tree editing, or by the administrator",
    ));
  }

  Ok(())
}

/// Whether the editor may change a unit as asked, judged on the tree as it stands: the administrator anywhere; a head
/// where an editing root stands strictly above the unit, and, for a move, one and the same root stands strictly above
/// the unit and at or above its new parent.
pub async fn may_change<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  unit: i32,
  ask: &UnitChange,
) -> Result<(), Refusal> {
  let Editor::Head(reader) = editor(db, headers).await? else {
    return Ok(());
  };
  let above = roots_on_path(db, &reader, unit, false).await?;

  if above.is_empty() {
    return Err(Refusal::forbidden(
      "a unit is changed by a head of a unit above it the head above that opened to tree editing, or by the \
       administrator",
    ));
  }

  if let Some(parent) = ask.parent {
    let under = roots_on_path(db, &reader, unit_number(parent)?, true).await?;

    if !above.iter().any(|root| under.contains(root)) {
      return Err(Refusal::forbidden(
        "a head moves a unit only within one unit open to their tree editing",
      ));
    }
  }

  Ok(())
}

/// Whether the editor may open or close a unit to tree editing: the administrator any unit, whether the call names
/// `Owner-Role: administrator` or sumida holds the reader the platform administrator; a head of its parent the units
/// under it, so no head opens their own; a company is opened by the administrator alone.
async fn may_open<C: ConnectionTrait>(db: &C, editor: &Editor, unit: i32) -> Result<(), Refusal> {
  let parent = parent_of(db, unit).await?;
  let Editor::Head(reader) = editor else {
    return Ok(());
  };

  if reader.administrator {
    return Ok(());
  }

  if let Some(parent) = parent
    && reader.heads(db, parent).await?
  {
    return Ok(());
  }

  Err(Refusal::forbidden(
    "a unit is opened to tree editing by a head of the unit above it or by the platform administrator",
  ))
}

/// A unit opened to tree editing, kept as it stood where it was open, or closed.
pub async fn set_open<C: ConnectionTrait>(
  db: &C,
  unit: i32,
  open: bool,
  by: Option<i32>,
) -> Result<(), Refusal> {
  if open {
    run(
      db,
      r#"INSERT INTO "unit_tree_edits" ("unit_id", "allowed_by", "allowed_at") VALUES ($1, $2::bigint, $3)
         ON CONFLICT ("unit_id") DO NOTHING"#,
      vec![unit.into(), by.into(), now_ms().into()],
    )
    .await?;
  } else {
    run(db, r#"DELETE FROM "unit_tree_edits" WHERE "unit_id" = $1"#, vec![unit.into()]).await?;
  }

  Ok(())
}

async fn tree_edit_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(unit): Path<String>,
  Body(ask): Body<TreeEditAsk>,
) -> Result<StatusCode, Refusal> {
  let db = &service.db;
  let unit = unit_in(&unit)?;
  let editor = editor(db, &headers).await?;

  may_open(db, &editor, unit).await?;
  set_open(db, unit, ask.open, editor.user()).await?;

  Ok(StatusCode::NO_CONTENT)
}

/// What the tree read is asked for: the company.
#[derive(Debug, Deserialize)]
pub struct TreeAsk {
  company: Option<String>,
}

/// One unit of the company as the tree read finds it.
struct Standing {
  id: i32,
  name: String,
  parent: Option<i32>,
  picture: Option<String>,
  open: bool,
}

/// Every unit of a company, each after its parent, with whether it is open.
async fn company_units<C: ConnectionTrait>(db: &C, company: i32) -> Result<Vec<Standing>, Refusal> {
  let rows = all(
    db,
    r#"SELECT o."id", o."name", o."parent_id", p."set_at" AS "picture_at",
         EXISTS (SELECT 1 FROM "unit_tree_edits" t WHERE t."unit_id" = o."id") AS "open",
         (SELECT string_agg(lpad(a."ancestor_id"::text, 10, '0'), '/' ORDER BY a."depth" DESC)
            FROM "org_closure" a WHERE a."descendant_id" = o."id") AS "place"
       FROM "org_closure" c
       JOIN "organizations" o ON o."id" = c."descendant_id"
       LEFT JOIN "unit_pictures" p ON p."unit_id" = o."id"
       WHERE c."ancestor_id" = $1
       ORDER BY "place""#,
    vec![company.into()],
  )
  .await?;

  rows
    .iter()
    .map(|row| {
      let id: i32 = row.try_get("", "id")?;

      Ok(Standing {
        id,
        name: row.try_get("", "name")?,
        parent: row.try_get("", "parent_id")?,
        picture: unit_pictures::address_in(row, i64::from(id), "picture_at")?,
        open: row.try_get("", "open")?,
      })
    })
    .collect()
}

/// The units of a company the editor reaches, each after its parent, with what the editor may do on each: the
/// administrator every unit and everything; a head the units they head, as the organisation's reads count a head,
/// and the rules the write routes judge by.
pub async fn tree<C: ConnectionTrait>(db: &C, editor: &Editor, company: i32) -> Result<UnitTree, Refusal> {
  let absent = || Refusal::absent(format!("no company {company}"));

  one(
    db,
    r#"SELECT 1 FROM "organizations" WHERE "id" = $1::bigint AND "parent_id" IS NULL"#,
    vec![company.into()],
  )
  .await?
  .ok_or_else(absent)?;

  // For each unit read so far: whether the reader heads it, and whether an editing root stands at or above it.
  let mut seen: HashMap<i32, (bool, bool)> = HashMap::new();
  let mut units = vec![];

  for unit in company_units(db, company).await? {
    let row = |may_open: bool, may_edit_under: bool, may_edit: bool| UnitTreeRow {
      id: i64::from(unit.id),
      name: unit.name.clone(),
      parent: unit.parent.map(i64::from),
      picture: unit.picture.clone(),
      open: unit.open,
      may_open,
      may_edit_under,
      may_edit,
    };

    let reader = match editor {
      Editor::Administrator(_) => {
        units.push(row(true, true, true));
        continue;
      }
      Editor::Head(reader) => reader,
    };
    let (parent_headed, parent_under) =
      unit.parent.and_then(|parent| seen.get(&parent).copied()).unwrap_or((false, false));
    // sumida's `manage` reaches every unit below a headed one, so only a unit whose parent is not headed is asked.
    let headed = parent_headed || reader.heads(db, unit.id).await?;
    let under = parent_under || (headed && unit.open);

    seen.insert(unit.id, (headed, under));

    if headed {
      units.push(row(reader.administrator || parent_headed, under, parent_under));
    }
  }

  if units.is_empty() {
    return Err(absent());
  }

  Ok(UnitTree { units })
}

async fn tree_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Query(ask): Query<TreeAsk>,
) -> Answer<UnitTree> {
  let company = ask
    .company
    .as_deref()
    .map(str::trim)
    .filter(|company| !company.is_empty())
    .ok_or_else(|| Refusal::bad("the tree read names no company"))?;
  let company = unit_in(company)?;
  let editor = editor(&service.db, &headers).await?;

  Ok(Json(tree(&service.db, &editor, company).await?))
}
