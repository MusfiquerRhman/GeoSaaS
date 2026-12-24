-- Preserve the existing review value and unzoned timestamp independently of future shifts.
ALTER TABLE users ADD COLUMN is_read_only boolean NOT NULL DEFAULT false;
ALTER TABLE employees ADD COLUMN phone varchar(20), ADD COLUMN email varchar(100);
ALTER TABLE trusted_devices ADD COLUMN legacy_metadata jsonb;
ALTER TABLE office_locations ALTER COLUMN radius_meters DROP NOT NULL, ADD COLUMN address text;
ALTER TABLE attendance_events
  ADD COLUMN legacy_submitted_at timestamp(6), ADD COLUMN legacy_status integer,
  ADD COLUMN notes text, ADD COLUMN address text, ADD COLUMN latitude double precision,
  ADD COLUMN longitude double precision, ADD COLUMN distance double precision, ADD COLUMN location_id uuid,
  ADD CONSTRAINT attendance_events_location_id_fkey FOREIGN KEY (location_id)
    REFERENCES office_locations(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE evidence ALTER COLUMN storage_key DROP NOT NULL,
  ADD COLUMN source_reference_hash char(64),
  ADD COLUMN verification_state text NOT NULL DEFAULT 'pending',
  ADD CHECK (storage_key IS NOT NULL OR source_reference_hash IS NOT NULL),
  ADD CHECK (verification_state IN ('pending','verified','missing_local','invalid','conflict')),
  ADD CHECK (verification_state <> 'verified' OR storage_key IS NOT NULL);
