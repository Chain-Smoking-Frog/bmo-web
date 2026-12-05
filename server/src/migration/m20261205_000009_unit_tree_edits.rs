//! Which units are open to tree editing by their own heads (docs/accounts.md, 「The tables」): its way up makes
//! `unit_tree_edits`, one row a unit open; its way down drops it.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261205_000009_unit_tree_edits";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("unit_tree_edits.sql");

/// The way down.
pub const DOWN: &str = include_str!("unit_tree_edits.down.sql");

pub struct Migration;

impl MigrationName for Migration {
  fn name(&self) -> &str {
    NAME
  }
}

#[async_trait::async_trait]
impl MigrationTrait for Migration {
  async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
    manager.get_connection().execute_unprepared(UP).await?;

    Ok(())
  }

  async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
    manager.get_connection().execute_unprepared(DOWN).await?;

    Ok(())
  }
}
