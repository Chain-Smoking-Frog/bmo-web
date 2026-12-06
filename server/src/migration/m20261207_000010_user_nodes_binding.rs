//! The binding alone kept on an account's machine (docs/accounts.md, 「The tables」): its way up keeps every
//! `user_nodes` row as it stood in `user_nodes_retired`, drops the designations and the co-owned and default marks,
//! which agency's records hold, and keys the table by its account again; its way down puts them back from the kept
//! rows and drops those.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261207_000010_user_nodes_binding";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("user_nodes_binding.sql");

/// The way down.
pub const DOWN: &str = include_str!("user_nodes_binding.down.sql");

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
