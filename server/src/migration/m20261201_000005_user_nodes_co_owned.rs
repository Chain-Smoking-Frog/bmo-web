//! The co-owned mark and the default node (docs/accounts.md, 「The tables」): its way up names `user_nodes`' mark
//! `co_owned`, keeping every row's value, and adds `is_default`, at most one an account, marking each account's
//! binding its default; its way down drops the default and names the mark `shared` again.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261201_000005_user_nodes_co_owned";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("user_nodes_co_owned.sql");

/// The way down.
pub const DOWN: &str = include_str!("user_nodes_co_owned.down.sql");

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
