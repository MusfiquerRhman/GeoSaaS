-- Only mounted by the local GeoPunch overlay, on an independent volume.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE alohris_migrate;
\i /opt/geopunch/schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO alohris_web;
COMMIT;
