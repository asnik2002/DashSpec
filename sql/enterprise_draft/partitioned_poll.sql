-- DRAFT ONLY. Dedicated approved SQL Server test database; never source DB.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
-- Monthly UTC boundaries; all partitions on PRIMARY until storage survey.
DECLARE @bounds nvarchar(max)=N'', @d date='20260101';
WHILE @d<='20320101' BEGIN
 SET @bounds=@bounds+CASE WHEN LEN(@bounds)>0 THEN N',' ELSE N'' END+QUOTENAME(CONVERT(char(8),@d,112),'''');
 SET @d=DATEADD(month,1,@d);
END;
EXEC(N'CREATE PARTITION FUNCTION ds_poll_month(date) AS RANGE RIGHT FOR VALUES ('+@bounds+N')');
CREATE PARTITION SCHEME ds_poll_month_ps AS PARTITION ds_poll_month ALL TO ([PRIMARY]);
EXEC(N'CREATE SCHEMA bigdata AUTHORIZATION dbo');
CREATE TABLE bigdata.poll_fact (
 slot_day date NOT NULL, slot_end_utc datetime2(0) NOT NULL,
 product_id int NOT NULL, user_id int NOT NULL, device_id int NOT NULL,
 raw_id bigint NOT NULL, revision int NOT NULL CHECK(revision>0),
 CONSTRAINT CK_bd_day CHECK(slot_day=CONVERT(date,DATEADD(minute,-5,slot_end_utc))),
 CONSTRAINT CK_bd_grid CHECK(DATEPART(minute,slot_end_utc)%5=0 AND DATEPART(second,slot_end_utc)=0),
 CONSTRAINT PK_bd_fact PRIMARY KEY CLUSTERED(slot_day,product_id,slot_end_utc,user_id,device_id,raw_id)
) ON ds_poll_month_ps(slot_day);
CREATE INDEX IX_bd_user ON bigdata.poll_fact(slot_day,user_id,slot_end_utc) INCLUDE(product_id,device_id) ON ds_poll_month_ps(slot_day);
CREATE TABLE bigdata.dirty_day(slot_day date NOT NULL PRIMARY KEY, generation bigint NOT NULL CHECK(generation>0));
CREATE TABLE bigdata.daily_product(slot_day date NOT NULL,product_id int NOT NULL,observations bigint NOT NULL,unique_users bigint NOT NULL,peak_users bigint NOT NULL,generation bigint NOT NULL,PRIMARY KEY(slot_day,product_id));
COMMIT;
-- Ingest contract: selected revisions only. Writer must serialize with refresh
-- per day and mark both old and new day dirty atomically with fact changes.
-- No automatic import or claim of authoritative identity.
