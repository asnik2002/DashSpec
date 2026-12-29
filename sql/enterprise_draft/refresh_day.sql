-- LEGACY PRODUCT-ONLY DRAFT: never use after multidimensional installation.
-- Caller binds @day date; writer uses same per-day application lock.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
IF @@TRANCOUNT<>0 THROW 51002,'Standalone transaction required',1;
-- OBJECT_ID can return NULL for objects hidden by metadata permissions.
-- Require visibility before deciding this is a product-only installation.
IF ISNULL(HAS_PERMS_BY_NAME(N'bigdata',N'SCHEMA',N'VIEW DEFINITION'),0)<>1
 THROW 51006,'Schema metadata visibility required',1;
IF OBJECT_ID(N'bigdata.daily_user',N'U') IS NOT NULL OR OBJECT_ID(N'bigdata.daily_device',N'U') IS NOT NULL
 THROW 51007,'Use multidimensional refresh',1;
IF @day IS NULL THROW 51004,'Missing day',1;
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @lock int,@generation bigint,@resource nvarchar(255)=N'ds-poll-day:'+CONVERT(nvarchar(10),@day,23);
 EXEC @lock=sys.sp_getapplock @Resource=@resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=10000;
 IF @lock<0 THROW 51001,'Day lock unavailable',1;
 SELECT @generation=generation FROM bigdata.dirty_day WITH(UPDLOCK,HOLDLOCK) WHERE slot_day=@day;
 IF @generation IS NOT NULL BEGIN
  -- A dirty generation must equal the persistent generation before publishing.
  IF NOT EXISTS(SELECT 1 FROM bigdata.day_generation WITH(UPDLOCK,HOLDLOCK)
                WHERE slot_day=@day AND generation=@generation)
   THROW 51008,'Inconsistent dirty generation',1;
  DELETE FROM bigdata.daily_product WHERE slot_day=@day;
  ;WITH counts AS (
   SELECT product_id,COUNT_BIG(*) observations,COUNT_BIG(DISTINCT user_id) unique_users
   FROM bigdata.poll_fact WHERE slot_day=@day GROUP BY product_id
  ), slots AS (
   SELECT product_id,slot_end_utc,COUNT_BIG(DISTINCT user_id) users_at_slot
   FROM bigdata.poll_fact WHERE slot_day=@day GROUP BY product_id,slot_end_utc
  ), peaks AS (SELECT product_id,MAX(users_at_slot) peak_users FROM slots GROUP BY product_id)
  INSERT bigdata.daily_product SELECT @day,c.product_id,c.observations,c.unique_users,p.peak_users,@generation FROM counts c JOIN peaks p ON p.product_id=c.product_id;
  DELETE FROM bigdata.dirty_day WHERE slot_day=@day AND generation=@generation;
  IF @@ROWCOUNT<>1 THROW 51009,'Dirty generation acknowledgement failed',1;
 END;
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
