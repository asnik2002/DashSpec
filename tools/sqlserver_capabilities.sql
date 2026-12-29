-- T00 / M01 preflight. ONLY run in the approved test database using an authorized account.
-- No DDL, DML, dynamic SQL, source queries, server or database names, or credential data.
-- Results must be reviewed by the owner and must NOT be committed to GitHub.
SELECT
    CONVERT(nvarchar(128), SERVERPROPERTY('ProductVersion')) AS product_version,
    CONVERT(nvarchar(128), SERVERPROPERTY('ProductLevel')) AS product_level,
    CONVERT(nvarchar(128), SERVERPROPERTY('Edition')) AS edition,
    CONVERT(int, SERVERPROPERTY('EngineEdition')) AS engine_edition;
SELECT
    compatibility_level, is_read_only, state_desc
FROM sys.databases
WHERE database_id = DB_ID();
