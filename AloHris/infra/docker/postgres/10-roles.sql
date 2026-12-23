-- Official postgres image runs this once, on a new volume only.
\set ON_ERROR_STOP on
\getenv web_password WEB_DB_PASSWORD
\getenv worker_password AUTOMATION_DB_PASSWORD
\getenv migration_password MIGRATION_DB_PASSWORD
BEGIN;
CREATE ROLE alohris_web LOGIN PASSWORD :'web_password';
CREATE ROLE alohris_automation LOGIN PASSWORD :'worker_password';
CREATE ROLE alohris_migrate LOGIN PASSWORD :'migration_password';
REVOKE ALL ON DATABASE alohris FROM PUBLIC;
GRANT CONNECT ON DATABASE alohris TO alohris_web, alohris_automation;
GRANT CONNECT, CREATE ON DATABASE alohris TO alohris_migrate;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO alohris_web, alohris_automation;
GRANT USAGE, CREATE ON SCHEMA public TO alohris_migrate;
-- Future platform and tenant migrations must grant access per object.
COMMIT;
