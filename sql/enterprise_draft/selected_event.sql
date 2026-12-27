-- DRAFT ONLY. Run after partitioned_poll.sql in approved test database.
IF DB_NAME() NOT LIKE N'DashSpec[_]Test[_]%' THROW 51000,'Wrong test database',1;
CREATE TABLE bigdata.selected_event (
 event_key binary(32) NOT NULL PRIMARY KEY,
 revision int NOT NULL CHECK(revision>0), raw_id bigint NOT NULL,
 slot_day date NOT NULL, slot_end_utc datetime2(0) NOT NULL,
 product_id int NOT NULL,user_id int NOT NULL,device_id int NOT NULL
);
-- Persistent generation survives dirty queue deletion.
CREATE TABLE bigdata.day_generation(slot_day date NOT NULL PRIMARY KEY,generation bigint NOT NULL CHECK(generation>0));
