//! Many machines an account (docs/accounts.md, 「The tables」): its way up keys `user_nodes` by account and machine
//! and marks every row it finds as its account's binding, at most one an account; its way down keeps each account's
//! binding alone and keys the table by account again.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261201_000004_user_nodes_many";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("user_nodes_many.sql");

/// The way down.
pub const DOWN: &str = include_str!("user_nodes_many.down.sql");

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
