-- 10474 – reporting groups only. No change to registration scopes or 10472/10473.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF to_regprocedure('public.tgp_10473_staff_meal_org_access(text)') IS NULL OR
 (SELECT count(*) FROM public.departments WHERE bu_code='GD' AND department_code IN ('OP','AC','SM') AND is_active)<>3
 THEN RAISE EXCEPTION '10474_VERIFY_10473_GD_DEPARTMENTS'; END IF;
END $$;
CREATE TABLE public.staff_meal_report_groups (
 bu_code text NOT NULL REFERENCES public.business_units(bu_code),
 group_code text NOT NULL CHECK(group_code ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
 group_name text NOT NULL CHECK(btrim(group_name)<>'' AND length(group_name)<=150),
 display_order integer NOT NULL DEFAULT 10000 CHECK(display_order>0),
 is_active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(bu_code,group_code)
);
CREATE TABLE public.staff_meal_report_group_memberships (
 membership_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 bu_code text NOT NULL,
 department_code text NOT NULL,
 group_code text NOT NULL,
 valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_to timestamptz,
 assigned_by text NOT NULL,
 ended_by text,
 FOREIGN KEY (bu_code,department_code) REFERENCES public.departments(bu_code,department_code),
 FOREIGN KEY (bu_code,group_code) REFERENCES public.staff_meal_report_groups(bu_code,group_code),
 CHECK(valid_to IS NULL OR valid_to>=valid_from),
 CHECK((valid_to IS NULL)=(ended_by IS NULL))
);
CREATE UNIQUE INDEX staff_meal_report_group_memberships_current_uidx ON public.staff_meal_report_group_memberships(bu_code,department_code) WHERE valid_to IS NULL;
CREATE INDEX staff_meal_report_group_memberships_history_idx ON public.staff_meal_report_group_memberships(bu_code,group_code,valid_from);
CREATE TABLE public.staff_meal_report_group_audit_logs (
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor text NOT NULL,
 action text NOT NULL CHECK(action IN ('group','membership')),
 entity_key jsonb NOT NULL,old_value jsonb NOT NULL,new_value jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['staff_meal_report_groups','staff_meal_report_group_memberships','staff_meal_report_group_audit_logs'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  IF t='staff_meal_report_group_audit_logs' THEN EXECUTE format('GRANT SELECT,INSERT ON TABLE public.%I TO service_role',t);
  ELSE EXECUTE format('GRANT SELECT,INSERT,UPDATE ON TABLE public.%I TO service_role',t); END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['staff_meal_report_group_memberships_membership_id_seq','staff_meal_report_group_audit_logs_audit_id_seq'] LOOP
  EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT USAGE ON SEQUENCE public.%I TO service_role',t);
 END LOOP;
END $$;
-- Only the explicitly approved Office reporting group; no registration assignments changed.
INSERT INTO public.staff_meal_report_groups(bu_code,group_code,group_name,display_order) VALUES('GD','OFFICE','Office',1);
INSERT INTO public.staff_meal_report_group_memberships(bu_code,department_code,group_code,assigned_by)
 VALUES('GD','OP','OFFICE','SYSTEM:10474_SEED'),('GD','AC','OFFICE','SYSTEM:10474_SEED'),('GD','SM','OFFICE','SYSTEM:10474_SEED');
INSERT INTO public.staff_meal_report_group_audit_logs(actor,action,entity_key,old_value,new_value)
 SELECT 'SYSTEM:10474_SEED','group',jsonb_build_object('bu_code',bu_code,'group_code',group_code),'null'::jsonb,to_jsonb(g) FROM public.staff_meal_report_groups g;
INSERT INTO public.staff_meal_report_group_audit_logs(actor,action,entity_key,old_value,new_value)
 SELECT 'SYSTEM:10474_SEED','membership',jsonb_build_object('bu_code',bu_code,'department_code',department_code),'null'::jsonb,to_jsonb(group_code) FROM public.staff_meal_report_group_memberships;

CREATE FUNCTION public.tgp_10474_staff_meal_report_groups_read(p_actor text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
 IF public.tgp_10473_staff_meal_org_access(p_actor)='none' THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 RETURN jsonb_build_object(
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.bu_code,g.display_order,g.group_code),'[]') FROM public.staff_meal_report_groups g),
 'memberships',(SELECT coalesce(jsonb_agg(jsonb_build_object('membership_id',m.membership_id::text,'bu_code',m.bu_code,'department_code',m.department_code,'group_code',m.group_code,'valid_from',m.valid_from) ORDER BY m.bu_code,m.department_code),'[]') FROM public.staff_meal_report_group_memberships m WHERE m.valid_to IS NULL));
END $$;

CREATE FUNCTION public.tgp_10474_staff_meal_report_groups_write(p_actor text,p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE k text;bu text;dep text;gcode text;gname text;ord integer;active boolean;t timestamptz;
 old_g public.staff_meal_report_groups%ROWTYPE;new_g public.staff_meal_report_groups%ROWTYPE;
 old_m public.staff_meal_report_group_memberships%ROWTYPE;entity jsonb;old_val jsonb;new_val jsonb;
BEGIN
 IF public.tgp_10473_staff_meal_org_access(p_actor)<>'edit' THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID'; END IF;
 k:=p->>'kind';bu:=p->>'buCode';
 IF coalesce(bu,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' OR NOT EXISTS(SELECT 1 FROM public.business_units b WHERE b.bu_code=bu) THEN RAISE EXCEPTION 'INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(10474,1);t:=clock_timestamp();
 IF k='group' THEN
  IF NOT(p ?& ARRAY['kind','buCode','code','name','order','active','expected']) OR (SELECT count(*) FROM jsonb_object_keys(p))<>7
   OR jsonb_typeof(p->'name') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'order') IS DISTINCT FROM 'number'
   OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p->'expected') NOT IN ('string','null')
   OR coalesce(p->>'order','') !~ '^[0-9]{1,10}$' OR (p->>'order')::numeric NOT BETWEEN 1 AND 2147483647
  THEN RAISE EXCEPTION 'INVALID'; END IF;
  gcode:=p->>'code';gname:=btrim(p->>'name');ord:=(p->>'order')::integer;active:=(p->>'active')::boolean;
  IF coalesce(gcode,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' OR coalesce(gname,'')='' OR length(gname)>150 THEN RAISE EXCEPTION 'INVALID'; END IF;
  SELECT * INTO old_g FROM public.staff_meal_report_groups g WHERE g.bu_code=bu AND g.group_code=gcode FOR UPDATE;
  IF (old_g.group_code IS NULL) IS DISTINCT FROM (p->>'expected' IS NULL) OR (old_g.group_code IS NOT NULL AND old_g.updated_at IS DISTINCT FROM (p->>'expected')::timestamptz) THEN RAISE EXCEPTION 'CONFLICT'; END IF;
  IF old_g.group_code IS NULL AND NOT EXISTS(SELECT 1 FROM public.business_units b WHERE b.bu_code=bu AND b.is_active) THEN RAISE EXCEPTION 'INVALID'; END IF;
  IF NOT active AND EXISTS(SELECT 1 FROM public.staff_meal_report_group_memberships m WHERE m.bu_code=bu AND m.group_code=gcode AND m.valid_to IS NULL) THEN RAISE EXCEPTION 'GROUP_IN_USE'; END IF;
  IF old_g.group_code IS NOT NULL AND old_g.group_name=gname AND old_g.display_order=ord AND old_g.is_active=active THEN RETURN; END IF;
  INSERT INTO public.staff_meal_report_groups AS g(bu_code,group_code,group_name,display_order,is_active,updated_at)
   VALUES(bu,gcode,gname,ord,active,t) ON CONFLICT (bu_code,group_code)
   DO UPDATE SET group_name=excluded.group_name,display_order=excluded.display_order,is_active=excluded.is_active,updated_at=excluded.updated_at RETURNING * INTO new_g;
  entity:=jsonb_build_object('bu_code',bu,'group_code',gcode);old_val:=CASE WHEN old_g.group_code IS NULL THEN 'null'::jsonb ELSE to_jsonb(old_g) END;new_val:=to_jsonb(new_g);
 ELSIF k='membership' THEN
  IF NOT(p ?& ARRAY['kind','buCode','departmentCode','groupCode','expected']) OR (SELECT count(*) FROM jsonb_object_keys(p))<>5
   OR jsonb_typeof(p->'groupCode') NOT IN ('string','null') OR jsonb_typeof(p->'expected') NOT IN ('string','null') THEN RAISE EXCEPTION 'INVALID'; END IF;
  dep:=p->>'departmentCode';gcode:=p->>'groupCode';
  IF coalesce(dep,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' OR (gcode IS NOT NULL AND gcode !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$')
   OR (p->>'expected' IS NOT NULL AND p->>'expected' !~ '^[1-9][0-9]{0,18}$')
   OR NOT EXISTS(SELECT 1 FROM public.departments d WHERE d.bu_code=bu AND d.department_code=dep) THEN RAISE EXCEPTION 'INVALID'; END IF;
  SELECT * INTO old_m FROM public.staff_meal_report_group_memberships m WHERE m.bu_code=bu AND m.department_code=dep AND m.valid_to IS NULL FOR UPDATE;
  IF old_m.membership_id::text IS DISTINCT FROM p->>'expected' THEN RAISE EXCEPTION 'CONFLICT'; END IF;
  IF old_m.group_code IS NOT DISTINCT FROM gcode THEN RETURN; END IF;
  IF gcode IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.staff_meal_report_groups g WHERE g.bu_code=bu AND g.group_code=gcode AND g.is_active) THEN RAISE EXCEPTION 'INACTIVE_GROUP'; END IF;
  UPDATE public.staff_meal_report_group_memberships SET valid_to=t,ended_by=p_actor WHERE membership_id=old_m.membership_id;
  IF gcode IS NOT NULL THEN
   INSERT INTO public.staff_meal_report_group_memberships(bu_code,department_code,group_code,valid_from,assigned_by) VALUES(bu,dep,gcode,t,p_actor);
  END IF;
  entity:=jsonb_build_object('bu_code',bu,'department_code',dep);old_val:=coalesce(to_jsonb(old_m.group_code),'null'::jsonb);new_val:=coalesce(to_jsonb(gcode),'null'::jsonb);
 ELSE RAISE EXCEPTION 'INVALID'; END IF;
 INSERT INTO public.staff_meal_report_group_audit_logs(actor,action,entity_key,old_value,new_value) VALUES(p_actor,k,entity,old_val,new_val);
END $$;
REVOKE ALL ON FUNCTION public.tgp_10474_staff_meal_report_groups_read(text),public.tgp_10474_staff_meal_report_groups_write(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tgp_10474_staff_meal_report_groups_read(text),public.tgp_10474_staff_meal_report_groups_write(text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
