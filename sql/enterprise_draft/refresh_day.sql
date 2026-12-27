-- DRAFT: execute only within approved test database.
-- Caller binds @day date; writer uses same per-day application lock.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @lock int,@generation bigint,@resource nvarchar(255)=N'ds-poll-day:'+CONVERT(nvarchar(10),@day,23);
 EXEC @lock=sys.sp_getapplock @Resource=@resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=10000;
 IF @lock<0 THROW 51001,'Day lock unavailable',1;
 SELECT @generation=generation FROM bigdata.dirty_day WITH(UPDLOCK,HOLDLOCK) WHERE slot_day=@day;
 IF @generation IS NOT NULL BEGIN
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
 END;
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
