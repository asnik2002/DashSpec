-- M05 raw import, M06 existing agent (read-only source). Authoritative keys require survey.
CREATE TABLE ingest.source (
    source_id varchar(32) NOT NULL PRIMARY KEY,
    enabled bit NOT NULL DEFAULT 0,
    CONSTRAINT CK_source_id CHECK (source_id IN ('SRC-POLL','SRC-GUARD','SRC-SESS'))
);
CREATE TABLE ingest.channel (
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    enabled bit NOT NULL DEFAULT 0,
    CONSTRAINT PK_channel PRIMARY KEY (source_id,channel_id),
    CONSTRAINT FK_channel_source FOREIGN KEY (source_id) REFERENCES ingest.source(source_id),
    CONSTRAINT CK_channel_pair CHECK (
        (source_id='SRC-POLL' AND channel_id='POLL') OR
        (source_id='SRC-GUARD' AND channel_id='GUARD') OR
        (source_id='SRC-SESS' AND channel_id IN ('SESS-COUNT','SESS-FLEX')))
);
INSERT INTO ingest.source(source_id) VALUES ('SRC-POLL'),('SRC-GUARD'),('SRC-SESS');
INSERT INTO ingest.channel(source_id,channel_id) VALUES ('SRC-POLL','POLL'),('SRC-GUARD','GUARD'),('SRC-SESS','SESS-COUNT'),('SRC-SESS','SESS-FLEX');
CREATE TABLE ingest.batch (
    batch_id uniqueidentifier NOT NULL PRIMARY KEY,
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    started_at_utc datetime2(3) NOT NULL,
    finished_at_utc datetime2(3) NULL,
    data_mode varchar(12) NOT NULL CHECK(data_mode IN ('fixture','observed')),
    batch_status varchar(20) NOT NULL CHECK(batch_status IN ('running','completed','failed','cancelled')),
    cursor_before nvarchar(512) NULL,
    cursor_after nvarchar(512) NULL,
    CONSTRAINT FK_batch_channel FOREIGN KEY (source_id,channel_id) REFERENCES ingest.channel(source_id,channel_id),
    CONSTRAINT UQ_batch_source UNIQUE(batch_id,source_id,channel_id),
    CONSTRAINT CK_batch_time CHECK(finished_at_utc IS NULL OR finished_at_utc>=started_at_utc)
);
CREATE TABLE ingest.source_cursor (
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    cursor_value nvarchar(512) NULL,
    last_success_utc datetime2(3) NULL,
    version rowversion NOT NULL,
    CONSTRAINT PK_source_cursor PRIMARY KEY (source_id,channel_id),
    CONSTRAINT FK_cursor_channel FOREIGN KEY(source_id,channel_id) REFERENCES ingest.channel(source_id,channel_id)
);
CREATE TABLE ingest.raw_revision (
    raw_id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
    batch_id uniqueidentifier NOT NULL,
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    source_record_id nvarchar(512) NULL,
    event_key binary(32) NOT NULL,
    revision int NOT NULL CHECK(revision>0),
    content_hash binary(32) NOT NULL,
    key_kind varchar(20) NOT NULL CHECK(key_kind IN ('source_record','provisional','snapshot')),
    event_time_utc datetime2(3) NOT NULL,
    received_at_utc datetime2(3) NOT NULL,
    source_modified_at_utc datetime2(3) NULL,
    payload_json nvarchar(max) NOT NULL,
    schema_version varchar(24) NOT NULL,
    CONSTRAINT FK_raw_batch FOREIGN KEY(batch_id,source_id,channel_id) REFERENCES ingest.batch(batch_id,source_id,channel_id),
    CONSTRAINT UQ_raw_key_revision UNIQUE(source_id,channel_id,event_key,revision),
    CONSTRAINT UQ_raw_identity UNIQUE(raw_id,source_id,channel_id)
);
CREATE INDEX IX_raw_time ON ingest.raw_revision(source_id,channel_id,event_time_utc) INCLUDE (received_at_utc,revision);
-- Repeat observations are evidence per batch; do not sum multiplicity across repeated imports.
CREATE TABLE ingest.batch_evidence (
    batch_id uniqueidentifier NOT NULL,
    raw_id bigint NOT NULL,
    source_id varchar(32) NOT NULL,
    channel_id varchar(32) NOT NULL,
    occurrence_count int NOT NULL CHECK(occurrence_count>0),
    CONSTRAINT PK_batch_evidence PRIMARY KEY(batch_id,raw_id),
    CONSTRAINT FK_evidence_batch FOREIGN KEY(batch_id,source_id,channel_id) REFERENCES ingest.batch(batch_id,source_id,channel_id),
    CONSTRAINT FK_evidence_raw FOREIGN KEY(raw_id,source_id,channel_id) REFERENCES ingest.raw_revision(raw_id,source_id,channel_id)
);
CREATE TABLE ingest.poll_observation (
    raw_id bigint NOT NULL PRIMARY KEY,
    user_name nvarchar(512) NOT NULL,
    computer_name nvarchar(512) NOT NULL,
    executable_name nvarchar(1024) NOT NULL,
    sample_local datetime2(0) NOT NULL,
    timezone_name nvarchar(128) NOT NULL,
    source_offset_minutes smallint NOT NULL CHECK(source_offset_minutes BETWEEN -840 AND 840),
    cpu_percent decimal(9,4) NULL CHECK(cpu_percent BETWEEN 0 AND 100),
    identity_quality varchar(20) NOT NULL CHECK(identity_quality IN ('provisional','confirmed','conflict')),
    CONSTRAINT FK_poll_raw FOREIGN KEY(raw_id) REFERENCES ingest.raw_revision(raw_id),
    CONSTRAINT CK_poll_5min CHECK(DATEPART(minute,sample_local)%5=0 AND DATEPART(second,sample_local)=0)
);
CREATE INDEX IX_poll_local ON ingest.poll_observation(sample_local) INCLUDE(cpu_percent);
