-- XVII.9 TEST-ONLY additive multidimensional daily aggregates.
-- Execute only after existing enterprise_draft/partitioned_poll.sql, selected_event.sql.
-- Requires approved SQL Server test database; no ALTER/DELETE of source tables.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'bigdata.daily_user',N'U') IS NULL
 CREATE TABLE bigdata.daily_user(slot_day date NOT NULL,user_id int NOT NULL,observations bigint NOT NULL,unique_products bigint NOT NULL,unique_devices bigint NOT NULL,generation bigint NOT NULL,CONSTRAINT PK_bd_daily_user PRIMARY KEY(slot_day,user_id));
IF OBJECT_ID(N'bigdata.daily_device',N'U') IS NULL
 CREATE TABLE bigdata.daily_device(slot_day date NOT NULL,device_id int NOT NULL,observations bigint NOT NULL,unique_users bigint NOT NULL,unique_products bigint NOT NULL,generation bigint NOT NULL,CONSTRAINT PK_bd_daily_device PRIMARY KEY(slot_day,device_id));
COMMIT;
-- Existing installations must migrate through reviewed test migration before enabling the new API.
