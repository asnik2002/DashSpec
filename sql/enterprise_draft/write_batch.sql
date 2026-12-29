-- DRAFT. Caller supplies #poll_batch(event_key binary(32) PRIMARY KEY,
-- revision int, raw_id bigint, slot_end_utc datetime2(0), product_id int,user_id int,device_id int).
-- Only explicitly selected revisions; source identity is resolved upstream.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
SET XACT_ABORT ON;
IF @@TRANCOUNT<>0 THROW 51002,'Standalone transaction required',1;
IF (SELECT COUNT_BIG(*) FROM #poll_batch)>10000 THROW 51003,'Batch too large',1;
IF EXISTS(SELECT 1 FROM #poll_batch WHERE event_key IS NULL OR revision IS NULL OR revision<1 OR raw_id IS NULL OR raw_id<1 OR slot_end_utc IS NULL OR slot_end_utc<'20000101' OR DATEPART(minute,slot_end_utc)%5<>0 OR DATEPART(second,slot_end_utc)<>0 OR product_id IS NULL OR product_id<1 OR user_id IS NULL OR user_id<1 OR device_id IS NULL OR device_id<1) THROW 51004,'Invalid batch',1;
BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @lock int,@day date,@resource nvarchar(255);
 EXEC @lock=sys.sp_getapplock @Resource=N'ds-poll-writer',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=10000;
 IF @lock<0 THROW 51001,'Writer lock unavailable',1;
 -- A raw row must not be claimed by more than one currently selected event.
 -- Conservative rejection of ownership transfer even in a simultaneous batch;
 -- historical lineage uniqueness requires the approved upstream store.
 IF EXISTS(SELECT raw_id FROM #poll_batch GROUP BY raw_id HAVING COUNT_BIG(*)>1)
    OR EXISTS(SELECT 1 FROM #poll_batch b JOIN bigdata.selected_event s
              ON b.raw_id=s.raw_id AND b.event_key<>s.event_key)
  THROW 51010,'Raw row owned by multiple events',1;
 IF EXISTS(SELECT 1 FROM #poll_batch b JOIN bigdata.selected_event s ON s.event_key=b.event_key WHERE b.revision<s.revision OR (b.revision=s.revision AND (b.raw_id<>s.raw_id OR b.slot_end_utc<>s.slot_end_utc OR b.product_id<>s.product_id OR b.user_id<>s.user_id OR b.device_id<>s.device_id))) THROW 51005,'Conflicting or stale revision',1;
 SELECT b.*,CONVERT(date,DATEADD(minute,-5,b.slot_end_utc)) slot_day INTO #changes FROM #poll_batch b LEFT JOIN bigdata.selected_event s ON s.event_key=b.event_key WHERE s.event_key IS NULL OR b.revision>s.revision;
 SELECT slot_day INTO #days FROM (SELECT slot_day FROM #changes UNION SELECT s.slot_day FROM bigdata.selected_event s JOIN #changes c ON c.event_key=s.event_key) d;
 DECLARE days_cursor CURSOR LOCAL FAST_FORWARD FOR SELECT slot_day FROM #days ORDER BY slot_day;
 OPEN days_cursor;
 FETCH NEXT FROM days_cursor INTO @day;
 WHILE @@FETCH_STATUS=0 BEGIN
  SET @resource=N'ds-poll-day:'+CONVERT(nvarchar(10),@day,23);
  EXEC @lock=sys.sp_getapplock @Resource=@resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=10000;
  IF @lock<0 THROW 51001,'Day lock unavailable',1;
  FETCH NEXT FROM days_cursor INTO @day;
 END;
 CLOSE days_cursor; DEALLOCATE days_cursor;
 DECLARE @replaced bigint;
 SELECT @replaced=COUNT_BIG(*) FROM bigdata.selected_event s JOIN #changes c ON c.event_key=s.event_key;
 DELETE f FROM bigdata.poll_fact f JOIN bigdata.selected_event s ON f.slot_day=s.slot_day AND f.product_id=s.product_id AND f.slot_end_utc=s.slot_end_utc AND f.user_id=s.user_id AND f.device_id=s.device_id AND f.raw_id=s.raw_id AND f.revision=s.revision JOIN #changes c ON c.event_key=s.event_key;
 IF @@ROWCOUNT<>@replaced THROW 51011,'Selected fact missing or mismatched revision',1;
 DELETE s FROM bigdata.selected_event s JOIN #changes c ON c.event_key=s.event_key;
 IF @@ROWCOUNT<>@replaced THROW 51012,'Selected event replacement mismatch',1;
 INSERT bigdata.selected_event(event_key,revision,raw_id,slot_day,slot_end_utc,product_id,user_id,device_id) SELECT event_key,revision,raw_id,slot_day,slot_end_utc,product_id,user_id,device_id FROM #changes;
 INSERT bigdata.poll_fact(slot_day,slot_end_utc,product_id,user_id,device_id,raw_id,revision) SELECT slot_day,slot_end_utc,product_id,user_id,device_id,raw_id,revision FROM #changes;
 UPDATE g SET generation=g.generation+1 FROM bigdata.day_generation g JOIN #days d ON d.slot_day=g.slot_day;
 INSERT bigdata.day_generation SELECT d.slot_day,1 FROM #days d WHERE NOT EXISTS(SELECT 1 FROM bigdata.day_generation g WHERE g.slot_day=d.slot_day);
 DELETE q FROM bigdata.dirty_day q JOIN #days d ON d.slot_day=q.slot_day;
 INSERT bigdata.dirty_day SELECT g.slot_day,g.generation FROM bigdata.day_generation g JOIN #days d ON d.slot_day=g.slot_day;
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
