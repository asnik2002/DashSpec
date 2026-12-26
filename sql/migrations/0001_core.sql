-- DashSpec DRAFT for dedicated test database only, executed by checksum-journal wrapper.
-- M01 dbmeta; M00 settings; SQL Server T-SQL, minimum feature compatibility to be surveyed.
EXEC(N'CREATE SCHEMA core AUTHORIZATION dbo');
EXEC(N'CREATE SCHEMA ingest AUTHORIZATION dbo');
EXEC(N'CREATE SCHEMA quality AUTHORIZATION dbo');
EXEC(N'CREATE SCHEMA metrics AUTHORIZATION dbo');
EXEC(N'CREATE SCHEMA catalog AUTHORIZATION dbo');
EXEC(N'CREATE SCHEMA [license] AUTHORIZATION dbo');

CREATE TABLE core.setting_revision (
    scope_kind varchar(24) NOT NULL,
    scope_key nvarchar(128) NOT NULL,
    setting_key varchar(128) NOT NULL,
    revision int NOT NULL CHECK (revision > 0),
    value_json nvarchar(max) NOT NULL, -- validate schema in M00, no SQL JSON version assumption
    contract_version varchar(24) NOT NULL,
    recorded_at_utc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    actor_ref nvarchar(256) NOT NULL,
    CONSTRAINT PK_setting_revision PRIMARY KEY (scope_kind, scope_key, setting_key, revision)
);
CREATE TABLE catalog.product_alias_revision (
    alias_id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    external_name nvarchar(512) NOT NULL,
    product_ref nvarchar(128) NOT NULL,
    revision int NOT NULL CHECK (revision > 0),
    valid_from_utc datetime2(3) NOT NULL,
    valid_to_utc datetime2(3) NULL,
    CONSTRAINT CK_alias_period CHECK (valid_to_utc IS NULL OR valid_to_utc > valid_from_utc)
);
