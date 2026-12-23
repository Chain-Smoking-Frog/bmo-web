//! The service's migrations (docs/accounts.md, 「The tables」): the 1.0.0 baseline, which makes the whole schema,
//! sumida's tables among it, and the migrations after it, run by sea-orm's migrator, which keeps the versions it ran in its own table. sumida
//! runs no migrations of its own on this database; its boards and files stay unmade, and its rules over them read
//! as absent. Every place that migrates goes through `up`.

use sea_orm_migration::prelude::*;
use sea_orm_migration::sea_orm::{
  ConnectionTrait, DatabaseConnection, DbBackend, Statement, TransactionTrait,
};

pub mod m20261201_000001_baseline;
pub mod m20261201_000004_user_nodes_many;
pub mod m20261201_000005_user_nodes_co_owned;
pub mod m20261201_000006_item_talk;
pub mod m20261204_000007_unit_pictures;
pub mod m20261205_000008_node_services;
pub mod m20261205_000009_unit_tree_edits;
pub mod m20261207_000010_user_nodes_binding;
pub mod m20261207_000011_node_installs;
pub mod m20261208_000012_desktop_machines;
pub mod m20261208_000013_room_leaves;
pub mod m20261208_000014_no_move_administrator;
pub mod m20261208_000015_user_pictures;
pub mod m20261209_000016_lent_pictures;
pub mod m20261211_000017_designed_relations;
pub mod m20261212_000018_node_install_label;
pub mod m20261212_000019_own_photo_hidden;
pub mod m20261218_000020_own_photo_shown;
pub mod m20261222_000021_profile_message;
pub mod m20261223_000022_attach;
pub mod m20261223_000023_room_thinking_hidden;
pub mod m20261224_000024_designed_requests;
mod secret_kind_seeds;

/// The table the migrator keeps its record in, which is no part of the service's shape.
pub const MIGRATIONS_TABLE: &str = "seaql_migrations";

/// The migration that makes the schema whole.
pub const BASELINE: &str = m20261201_000001_baseline::NAME;

/// The migrations the baseline has taken in, which a record may name beside it.
pub const FOLDED: [&str; 2] = ["m20261201_000002_no_room_grants", "m20261201_000003_no_object_kinds"];

/// The migrations after the baseline, in the order they run, each with its way up as SQL.
pub const LATER: [(&str, &str); 21] = [
  (m20261201_000004_user_nodes_many::NAME, m20261201_000004_user_nodes_many::UP),
  (m20261201_000005_user_nodes_co_owned::NAME, m20261201_000005_user_nodes_co_owned::UP),
  (m20261201_000006_item_talk::NAME, m20261201_000006_item_talk::UP),
  (m20261204_000007_unit_pictures::NAME, m20261204_000007_unit_pictures::UP),
  (m20261205_000008_node_services::NAME, m20261205_000008_node_services::UP),
  (m20261205_000009_unit_tree_edits::NAME, m20261205_000009_unit_tree_edits::UP),
  (m20261207_000010_user_nodes_binding::NAME, m20261207_000010_user_nodes_binding::UP),
  (m20261207_000011_node_installs::NAME, m20261207_000011_node_installs::UP),
  (m20261208_000012_desktop_machines::NAME, m20261208_000012_desktop_machines::UP),
  (m20261208_000013_room_leaves::NAME, m20261208_000013_room_leaves::UP),
  (m20261208_000014_no_move_administrator::NAME, m20261208_000014_no_move_administrator::UP),
  (m20261208_000015_user_pictures::NAME, m20261208_000015_user_pictures::UP),
  (m20261209_000016_lent_pictures::NAME, m20261209_000016_lent_pictures::UP),
  (m20261211_000017_designed_relations::NAME, m20261211_000017_designed_relations::UP),
  (m20261212_000018_node_install_label::NAME, m20261212_000018_node_install_label::UP),
  (m20261212_000019_own_photo_hidden::NAME, m20261212_000019_own_photo_hidden::UP),
  (m20261218_000020_own_photo_shown::NAME, m20261218_000020_own_photo_shown::UP),
  (m20261222_000021_profile_message::NAME, m20261222_000021_profile_message::UP),
  (m20261223_000022_attach::NAME, m20261223_000022_attach::UP),
  (m20261223_000023_room_thinking_hidden::NAME, m20261223_000023_room_thinking_hidden::UP),
  (m20261224_000024_designed_requests::NAME, m20261224_000024_designed_requests::UP),
];

/// What the baseline no longer makes, taken from an install that still holds it.
const FOLD: &str = include_str!("folded.sql");

/// The record an install from before 1.0.0 holds once every migration of its last release ran, sumida's among
/// them, in the order that release ran them. Its schema is the baseline's, with what the baseline no longer makes
/// beside it.
pub const BEFORE: [&str; 31] = [
  "m20261019_000000_extensions",
  "init",
  "rebac",
  "access_log",
  "m20261019_000001_tables",
  "m20261019_000002_document_talk",
  "m20261104_000001_user_profiles",
  "m20261111_000001_invites",
  "m20261111_000002_departures",
  "m20261112_000001_secret_kinds",
  "m20261115_000001_card_and_delivery_kinds",
  "m20261116_000001_shared_nodes",
  "m20261116_000002_invite_names",
  "m20261116_000003_agent_profiles",
  "m20261116_000004_sign_ins",
  "m20261117_000001_presence_hidden",
  "m20261118_000001_organisation_roles",
  "m20261118_000002_node_bound_at",
  "membership",
  "membership_metering",
  "m20261119_000001_supply",
  "m20261120_000001_supply_overrides",
  "m20261123_000001_delegation_chain",
  "m20261124_000001_agent_defaults_on_chain",
  "m20261125_000001_languages",
  "m20261126_000001_supply_run_keys",
  "m20261127_000001_supply_sources_one",
  "m20261128_000001_account_security",
  "m20261129_000001_guides",
  "m20261130_000001_removals",
  "m20261130_000007_machine_share_asks",
];

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
  fn migrations() -> Vec<Box<dyn MigrationTrait>> {
    vec![
      Box::new(m20261201_000001_baseline::Migration),
      Box::new(m20261201_000004_user_nodes_many::Migration),
      Box::new(m20261201_000005_user_nodes_co_owned::Migration),
      Box::new(m20261201_000006_item_talk::Migration),
      Box::new(m20261204_000007_unit_pictures::Migration),
      Box::new(m20261205_000008_node_services::Migration),
      Box::new(m20261205_000009_unit_tree_edits::Migration),
      Box::new(m20261207_000010_user_nodes_binding::Migration),
      Box::new(m20261207_000011_node_installs::Migration),
      Box::new(m20261208_000012_desktop_machines::Migration),
      Box::new(m20261208_000013_room_leaves::Migration),
      Box::new(m20261208_000014_no_move_administrator::Migration),
      Box::new(m20261208_000015_user_pictures::Migration),
      Box::new(m20261209_000016_lent_pictures::Migration),
      Box::new(m20261211_000017_designed_relations::Migration),
      Box::new(m20261212_000018_node_install_label::Migration),
      Box::new(m20261212_000019_own_photo_hidden::Migration),
      Box::new(m20261218_000020_own_photo_shown::Migration),
      Box::new(m20261222_000021_profile_message::Migration),
      Box::new(m20261223_000022_attach::Migration),
      Box::new(m20261223_000023_room_thinking_hidden::Migration),
      Box::new(m20261224_000024_designed_requests::Migration),
    ]
  }
}

/// The migrations up over the database an address names.
pub async fn migrate(address: &str) -> Result<(), DbErr> {
  let mut options = sea_orm_migration::sea_orm::ConnectOptions::new(address.to_owned());

  options.sqlx_logging(false);

  let db = sea_orm_migration::sea_orm::Database::connect(options).await?;

  up(&db).await?;
  db.close().await?;

  Ok(())
}

/// Every migration a database has not run yet, run on it, once an install from before 1.0.0 is taken as it
/// stands.
pub async fn up(db: &DatabaseConnection) -> Result<(), DbErr> {
  adopt(db).await?;

  Migrator::up(db, None).await
}

/// A record naming every migration of the last release before 1.0.0 and nothing else, or the baseline beside
/// migrations it has taken in, rewritten to name the baseline alone in one transaction, the migrations after the
/// baseline it ran kept, with what the baseline no longer makes taken away and every other table and row left as it
/// is; one naming only part of the last release's migrations refused with the last of them it holds. A database
/// with no record, an empty one, or one naming the baseline and no migration it took in is left to the migrator.
async fn adopt(db: &DatabaseConnection) -> Result<(), DbErr> {
  let tx = db.begin().await?;
  let statement = |sql: String, values: Vec<sea_orm::Value>| {
    Statement::from_sql_and_values(DbBackend::Postgres, sql, values)
  };
  let recorded = tx
    .query_one(statement(
      format!("SELECT to_regclass('{MIGRATIONS_TABLE}') IS NOT NULL AS held"),
      vec![],
    ))
    .await?
    .map(|row| row.try_get::<bool>("", "held"))
    .transpose()?
    .unwrap_or(false);

  if !recorded {
    return Ok(());
  }

  tx.execute_unprepared(&format!(r#"LOCK TABLE "{MIGRATIONS_TABLE}" IN EXCLUSIVE MODE"#))
    .await?;

  let held = tx
    .query_all(statement(format!(r#"SELECT "version" FROM "{MIGRATIONS_TABLE}""#), vec![]))
    .await?
    .into_iter()
    .map(|row| row.try_get::<String>("", "version"))
    .collect::<Result<Vec<_>, _>>()?;

  let later = |version: &str| LATER.iter().any(|(name, _)| *name == version);
  let folded = held.iter().any(|version| version == BASELINE)
    && held.iter().any(|version| FOLDED.contains(&version.as_str()))
    && held
      .iter()
      .all(|version| version == BASELINE || FOLDED.contains(&version.as_str()) || later(version));
  let before = !held.is_empty() && held.iter().all(|version| BEFORE.contains(&version.as_str()));

  if !folded && !before {
    return Ok(());
  }

  if before && held.len() != BEFORE.len() {
    let reached = BEFORE
      .iter()
      .rev()
      .find(|name| held.iter().any(|version| version == *name))
      .unwrap_or(&"");

    return Err(DbErr::Migration(format!(
      "the database holds the migrations of a release before 1.0.0 only through {reached}; that release's \
       last migration runs first"
    )));
  }

  tx.execute_unprepared(FOLD).await?;

  if folded {
    for version in FOLDED {
      tx.execute(statement(
        format!(r#"DELETE FROM "{MIGRATIONS_TABLE}" WHERE "version" = $1"#),
        vec![version.into()],
      ))
      .await?;
    }
  } else {
    tx.execute_unprepared(&format!(r#"DELETE FROM "{MIGRATIONS_TABLE}""#)).await?;
    tx.execute(statement(
      format!(
        r#"INSERT INTO "{MIGRATIONS_TABLE}" ("version", "applied_at") VALUES ($1, EXTRACT(EPOCH FROM now())::bigint)"#
      ),
      vec![BASELINE.into()],
    ))
    .await?;
  }

  tx.commit().await
}
