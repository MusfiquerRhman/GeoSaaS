ALTER TABLE outbox_events ADD COLUMN run_key text, ADD COLUMN failed_at timestamptz(6),
  ADD COLUMN replay integer NOT NULL DEFAULT 0 CHECK (replay >= 0);
CREATE UNIQUE INDEX outbox_events_run_key_key ON outbox_events(run_key);
ALTER TABLE job_runs ADD COLUMN error_code text;
ALTER TABLE processed_events ADD COLUMN output jsonb;

-- Only these two example operations may originate here. History comes from the employee trigger.
CREATE FUNCTION request_sample(task text,actor uuid,request uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE w workspace%ROWTYPE; k text; e uuid; result uuid;
BEGIN
  SELECT * INTO STRICT w FROM workspace;
  IF task = 'report.daily' THEN
    k := task || '/' || w.generation || '/' || to_char(now() AT TIME ZONE w.time_zone, 'YYYY-MM-DD');
    IF actor IS NULL THEN
      SELECT id INTO actor FROM users WHERE is_admin AND is_active AND NOT is_read_only ORDER BY id LIMIT 1;
    END IF;
  ELSIF task = 'notification.test' THEN
    k := task || '/' || w.generation || '/' || actor || '/' || request;
  ELSE
    RAISE EXCEPTION 'Unknown sample task';
  END IF;
  IF NOT EXISTS (SELECT FROM users WHERE id=actor AND is_admin AND is_active AND NOT is_read_only) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(current_schema()),hashtext(k));
  SELECT id INTO result FROM outbox_events WHERE run_key=k;
  IF FOUND THEN RETURN result; END IF;
  INSERT INTO audit_events (tenant_id,generation,entity,record_id,revision,action,actor_id,request_id,after)
    VALUES (w.id,w.generation,task,gen_random_uuid(),1,'ADDED',actor,request,jsonb_build_object('runKey',k)) RETURNING id INTO e;
  INSERT INTO outbox_events (tenant_id,generation,event_id,kind,run_key)
    VALUES (w.id,w.generation,e,task,k) RETURNING id INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION request_sample(text,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION replay_failed(target uuid,actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE row_data outbox_events%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT FROM users WHERE id=actor AND is_admin AND is_active AND NOT is_read_only) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';
  END IF;
  UPDATE outbox_events o SET failed_at=NULL,published_at=NULL,replay=replay+1
    WHERE id=target AND failed_at IS NOT NULL AND NOT EXISTS (SELECT FROM processed_events WHERE outbox_id=o.id)
    AND EXISTS (SELECT FROM workspace w WHERE w.id=o.tenant_id AND w.generation=o.generation)
    RETURNING * INTO row_data;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO audit_events(tenant_id,generation,entity,record_id,revision,action,actor_id,request_id)
    VALUES(row_data.tenant_id,row_data.generation,'job.replay',target,row_data.replay,'UPDATE',actor,gen_random_uuid());
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION replay_failed(uuid,uuid) FROM PUBLIC;
