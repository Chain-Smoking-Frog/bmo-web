//! No account is the deployment's own (docs/accounts.md, 「The platform administrators」): its way up drops the
//! function naming the data move's user, the console tables' default to it and its setting; its way down makes the
//! function and the defaults again.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261208_000014_no_move_administrator";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("no_move_administrator.sql");

/// The way down.
pub const DOWN: &str = include_str!("no_move_administrator.down.sql");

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
