ALTER TABLE workspace ADD CHECK (singleton AND generation > 0);
ALTER TABLE employees ADD CHECK (employee_no = btrim(employee_no) AND employee_no <> '' AND btrim(name) <> '' AND revision > 0);
ALTER TABLE users ADD CHECK (login = lower(btrim(login)) AND login <> '');
ALTER TABLE shift_assignments ADD CHECK (ends_at > starts_at);
ALTER TABLE employment_assignments ADD CHECK (ends_on IS NULL OR ends_on >= starts_on);
ALTER TABLE office_locations ADD CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180 AND radius_meters > 0);
ALTER TABLE evidence ADD CHECK (starts_with(storage_key, tenant_id::text || '/') AND storage_key !~ '(^|/)[.][.](/|$)');
ALTER TABLE sessions ADD CHECK (generation > 0);

-- The migration session has locked and selected this tenant's schema.
-- Freeze the function's path here. Runtime roles cannot create objects on it.
CREATE FUNCTION capture_employee_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  actor uuid := nullif(current_setting('alohris.actor_id', true), '')::uuid;
  request uuid := nullif(current_setting('alohris.request_id', true), '')::uuid;
  tenant workspace%ROWTYPE;
  eid uuid;
  prior jsonb;
  units jsonb;
BEGIN
  SELECT * INTO STRICT tenant FROM workspace;
  IF actor IS NULL OR request IS NULL OR NOT EXISTS (SELECT FROM users WHERE id = actor AND is_active) THEN
    RAISE EXCEPTION 'Missing audit context' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id <> OLD.id OR NEW.revision <> OLD.revision + 1 THEN
      RAISE EXCEPTION 'Expected the next employee revision' USING ERRCODE = '23514';
    END IF;
    prior := jsonb_build_object('name', OLD.name, 'employeeNo', OLD.employee_no);
  ELSIF NEW.revision <> 1 THEN
    RAISE EXCEPTION 'Expected revision 1' USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('companyId',company_id,'departmentId',department_id)), '[]')
    INTO units FROM employment_assignments
    WHERE employee_id = NEW.id AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date);
  INSERT INTO audit_events (tenant_id,generation,entity,record_id,revision,action,actor_id,request_id,scope,before,after)
    VALUES (tenant.id,tenant.generation,'employees',NEW.id,NEW.revision,
      (CASE WHEN TG_OP='INSERT' THEN 'ADDED' ELSE 'UPDATE' END)::"AuditAction",
      actor,request,units,prior,jsonb_build_object('name',NEW.name,'employeeNo',NEW.employee_no))
    RETURNING id INTO eid;
  INSERT INTO outbox_events (tenant_id,generation,event_id,kind)
    VALUES (tenant.id,tenant.generation,eid,'history.employee');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION capture_employee_change() FROM PUBLIC;
CREATE TRIGGER employee_audit AFTER INSERT OR UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION capture_employee_change();

-- The worker can project only the record and revision saved with that event.
CREATE FUNCTION verify_employee_projection() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM audit_events WHERE id=NEW.event_id AND entity='employees'
                   AND record_id=NEW.record_id AND revision=NEW.revision) THEN
    RAISE EXCEPTION 'History does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION verify_employee_projection() FROM PUBLIC;
CREATE TRIGGER history_source BEFORE INSERT ON employees_history
  FOR EACH ROW EXECUTE FUNCTION verify_employee_projection();
