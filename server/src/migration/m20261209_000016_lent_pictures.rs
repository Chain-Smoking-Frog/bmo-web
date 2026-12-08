//! A company's default picture gone (docs/accounts.md, 「The tables」): its way up moves the pictures kept to
//! `lent_pictures` and drops `company_agents` with the chain's `agent-profile.picture`; its way down makes the table
//! again from what is left.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261209_000016_lent_pictures";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("lent_pictures.sql");

/// The way down.
pub const DOWN: &str = include_str!("lent_pictures.down.sql");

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
