-- M10 priorities/quality, M12 derived values, M09 source-specific license snapshots.
CREATE TABLE quality.day_revision (
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    business_day date NOT NULL,
    timezone_name nvarchar(128) NOT NULL,
    revision int NOT NULL CHECK(revision>0),
    day_status varchar(20) NOT NULL CHECK(day_status IN ('provisional','awaiting_close','closed','corrected','incomplete')),
    reason nvarchar(512) NOT NULL,
    as_of_utc datetime2(3) NOT NULL,
    closed_at_utc datetime2(3) NULL,
    coverage decimal(9,6) NULL CHECK(coverage BETWEEN 0 AND 1),
    CONSTRAINT PK_day_revision PRIMARY KEY(source_id,channel_id,business_day,timezone_name,revision),
    CONSTRAINT FK_day_channel FOREIGN KEY(source_id,channel_id) REFERENCES ingest.channel(source_id,channel_id),
    CONSTRAINT CK_day_closed CHECK((day_status IN ('closed','corrected') AND closed_at_utc IS NOT NULL) OR (day_status NOT IN ('closed','corrected') AND closed_at_utc IS NULL))
);
CREATE TABLE quality.source_profile (
    profile_id bigint IDENTITY(1,1) PRIMARY KEY,
    product_ref nvarchar(128) NOT NULL,
    metric_id varchar(128) NOT NULL,
    revision int NOT NULL CHECK(revision>0),
    scope_key nvarchar(128) NOT NULL,
    mode varchar(24) NOT NULL CHECK(mode IN ('strict','preferred-fallback','compare')),
    max_lag_seconds int NOT NULL CHECK(max_lag_seconds>=0),
    min_coverage decimal(9,6) NOT NULL CHECK(min_coverage BETWEEN 0 AND 1),
    recorded_at_utc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_profile_version UNIQUE(product_ref,metric_id,scope_key,revision)
);
CREATE TABLE quality.source_priority_item (
    profile_id bigint NOT NULL,
    rank_order int NOT NULL CHECK(rank_order>=1),
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    CONSTRAINT PK_priority PRIMARY KEY(profile_id,rank_order),
    CONSTRAINT UQ_priority_channel UNIQUE(profile_id,source_id,channel_id),
    CONSTRAINT FK_priority_profile FOREIGN KEY(profile_id) REFERENCES quality.source_profile(profile_id),
    CONSTRAINT FK_priority_channel FOREIGN KEY(source_id,channel_id) REFERENCES ingest.channel(source_id,channel_id)
);
CREATE TABLE [license].source_snapshot (
    raw_id bigint NOT NULL PRIMARY KEY,
    pool_ref nvarchar(256) NOT NULL,
    feature_ref nvarchar(256) NOT NULL,
    unit varchar(32) NOT NULL,
    capacity int NULL CHECK(capacity>=0),
    used_count int NULL CHECK(used_count>=0),
    session_ref nvarchar(256) NULL,
    CONSTRAINT FK_license_raw FOREIGN KEY(raw_id) REFERENCES ingest.raw_revision(raw_id)
);
CREATE TABLE metrics.source_observation (
    observation_id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
    raw_id bigint NOT NULL,
    metric_id varchar(128) NOT NULL,
    definition_version varchar(32) NOT NULL,
    period_from_utc datetime2(3) NOT NULL,
    period_to_utc datetime2(3) NOT NULL,
    unit varchar(32) NOT NULL,
    numeric_value decimal(28,9) NULL,
    quality varchar(20) NOT NULL,
    coverage decimal(9,6) NULL CHECK(coverage BETWEEN 0 AND 1),
    CONSTRAINT CK_observation_period CHECK(period_to_utc>period_from_utc),
    CONSTRAINT FK_observation_raw FOREIGN KEY(raw_id) REFERENCES ingest.raw_revision(raw_id),
    CONSTRAINT UQ_observation_raw_metric UNIQUE(raw_id,metric_id,definition_version,period_from_utc,period_to_utc)
);
CREATE TABLE metrics.effective_revision (
    effective_id bigint IDENTITY(1,1) PRIMARY KEY,
    product_ref nvarchar(128) NOT NULL,
    metric_id varchar(128) NOT NULL,
    profile_id bigint NOT NULL,
    period_from_utc datetime2(3) NOT NULL,
    period_to_utc datetime2(3) NOT NULL,
    revision int NOT NULL CHECK(revision>0),
    selected_observation_id bigint NULL,
    resolution_reason nvarchar(512) NOT NULL,
    computed_at_utc datetime2(3) NOT NULL,
    CONSTRAINT CK_effective_period CHECK(period_to_utc>period_from_utc),
    CONSTRAINT FK_effective_profile FOREIGN KEY(profile_id) REFERENCES quality.source_profile(profile_id),
    CONSTRAINT FK_effective_obs FOREIGN KEY(selected_observation_id) REFERENCES metrics.source_observation(observation_id),
    CONSTRAINT UQ_effective UNIQUE(product_ref,metric_id,profile_id,period_from_utc,period_to_utc,revision)
);
