BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regprocedure('public.tgp_10473_staff_meal_org_access(text)') IS NULL OR
    to_regprocedure('public.tgp_10474_staff_meal_report_groups_read(text)') IS NULL OR
    to_regprocedure('public.tgp_work_status_at(text,date)') IS NULL
 THEN RAISE EXCEPTION '10475_VERIFY_PREVIOUS_RELEASES'; END IF;
END $$;
CREATE TABLE public.staff_meal_registrations (
 bu_code text NOT NULL,department_code text NOT NULL,meal_date date NOT NULL,meal_type text NOT NULL CHECK(meal_type IN ('LUNCH','DINNER')),
 quantity integer NOT NULL CHECK(quantity BETWEEN 0 AND 10000),source text NOT NULL CHECK(source IN ('MANUAL','AUTO')),
 revision integer NOT NULL DEFAULT 1,updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(bu_code,department_code,meal_date,meal_type),FOREIGN KEY(bu_code,department_code) REFERENCES public.departments(bu_code,department_code)
);
CREATE TABLE public.staff_meal_registration_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,bu_code text NOT NULL,department_code text NOT NULL,meal_date date NOT NULL,meal_type text NOT NULL,
 old_quantity integer,new_quantity integer,actor text NOT NULL,reason text,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX staff_meal_registration_date_idx ON public.staff_meal_registrations(meal_date,bu_code);
CREATE INDEX staff_meal_registration_audit_date_idx ON public.staff_meal_registration_audit(meal_date,bu_code,department_code);
CREATE TABLE public.staff_meal_delivery_settings (
 kitchen_code text PRIMARY KEY REFERENCES public.staff_meal_kitchens(kitchen_code),chat_id text NOT NULL CHECK(chat_id ~ '^-?[0-9]{1,20}$'),updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.staff_meal_report_outbox (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('DAILY','WEEKLY','CHANGE')),
 report_date date NOT NULL,bu_code text NOT NULL REFERENCES public.business_units(bu_code),kitchen_code text REFERENCES public.staff_meal_kitchens(kitchen_code),
 payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENDING','SENT','FAILED','UNCERTAIN')),
 attempted_at timestamptz,finished_at timestamptz,delivery_result text
);
CREATE UNIQUE INDEX staff_meal_report_once ON public.staff_meal_report_outbox(kind,report_date,bu_code) WHERE kind IN ('DAILY','WEEKLY');
CREATE INDEX staff_meal_outbox_pending_idx ON public.staff_meal_report_outbox(status,id);
CREATE TABLE public.staff_meal_job_runs (
 job text NOT NULL,service_date date NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(job,service_date)
);
CREATE FUNCTION public.tgp_10475_meal_access(a text)
RETURNS TABLE(bu_code text,department_code text,can_edit boolean,can_report boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 WITH actor AS (
 SELECT u.user_id,EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles r USING(role_code) WHERE ur.user_id=u.user_id AND r.is_active AND r.role_code='ADMIN') admin
 FROM public.users u WHERE u.username=a AND u.status='active' AND NOT u.must_change_password
 ), scope AS (
 SELECT d.bu_code,d.department_code,
 x.admin OR EXISTS(SELECT 1 FROM public.staff_meal_responsibilities r WHERE r.user_id=x.user_id AND r.valid_to IS NULL AND r.bu_code=d.bu_code AND (r.scope_type='BU' OR (r.scope_type='DEPARTMENT' AND r.department_code=d.department_code))) edit,
 x.admin OR EXISTS(SELECT 1 FROM public.staff_meal_responsibilities r WHERE r.user_id=x.user_id AND r.valid_to IS NULL AND ((r.scope_type='BU' AND r.bu_code=d.bu_code) OR (r.scope_type='KITCHEN' AND EXISTS(SELECT 1 FROM public.staff_meal_bu_kitchens k JOIN public.staff_meal_kitchens h USING(kitchen_code) WHERE k.bu_code=d.bu_code AND k.kitchen_code=r.kitchen_code AND k.valid_to IS NULL AND h.is_active)))) report
 FROM actor x CROSS JOIN public.departments d JOIN public.business_units b USING(bu_code)
 WHERE d.is_active AND d.staff_meals_enabled AND b.is_active AND b.staff_meals_enabled)
 SELECT bu_code,department_code,edit,report FROM scope WHERE edit OR report
$$;
CREATE FUNCTION public.tgp_10475_meal_forecast(p_from date,p_to date)
RETURNS TABLE(meal_date date,bu_code text,department_code text,lunch integer,dinner integer,scheduled integer,issues integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 WITH eligible AS (
 SELECT d.bu_code,d.department_code FROM public.departments d JOIN public.business_units b USING(bu_code)
 WHERE d.is_active AND d.staff_meals_enabled AND b.is_active AND b.staff_meals_enabled
 ), raw AS (
 SELECT r.work_date,r.employee_code,r.bu_code,r.department_code,
 bool_or(s.staff_meal_type='LUNCH') lunch,bool_or(s.staff_meal_type='DINNER') dinner,
 bool_or(s.shift_code IS NOT NULL AND s.staff_meal_type IS NULL) unknown
 FROM public.shift_registrations r JOIN eligible d USING(bu_code,department_code)
 JOIN public.employees e USING(employee_code)
 CROSS JOIN LATERAL (VALUES(r.shift_code),(r.second_shift_code)) c(code)
 LEFT JOIN public.shift_definitions s ON s.shift_code=c.code
 WHERE r.work_date BETWEEN p_from AND p_to AND e.join_date<=r.work_date
 AND (e.termination_date IS NULL OR e.termination_date>r.work_date)
 AND (e.status NOT IN ('NVNV','NVNN') OR e.termination_date IS NOT NULL)
 AND public.tgp_work_status_at(r.employee_code,r.work_date)='NORMAL'
 GROUP BY r.work_date,r.employee_code,r.bu_code,r.department_code
 ), dedup AS (
 SELECT *,count(*) OVER(PARTITION BY work_date,employee_code) n FROM raw
 ), agg AS (
 SELECT work_date,bu_code,department_code,
 count(*) FILTER(WHERE n=1 AND NOT unknown AND lunch)::integer lunch,
 count(*) FILTER(WHERE n=1 AND NOT unknown AND NOT coalesce(lunch,false) AND dinner)::integer dinner,
 count(*)::integer scheduled,count(*) FILTER(WHERE n>1 OR unknown)::integer issues
 FROM dedup GROUP BY work_date,bu_code,department_code)
 SELECT dt::date,d.bu_code,d.department_code,coalesce(x.lunch,0),coalesce(x.dinner,0),coalesce(x.scheduled,0),coalesce(x.issues,0)
 FROM eligible d CROSS JOIN generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') dt
 LEFT JOIN agg x ON x.work_date=dt::date AND x.bu_code=d.bu_code AND x.department_code=d.department_code
$$;
CREATE FUNCTION public.tgp_10475_daily_payload(p_bu text,p_date date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 WITH rows AS (
 SELECT coalesce(g.group_name,d.bu_code||d.department_code) label,coalesce(g.group_code,'DEPT:'||d.department_code) group_key,
 coalesce(g.display_order,10000) ordering,
 l.quantity lunch,t.quantity dinner
 FROM public.departments d JOIN public.business_units b USING(bu_code)
 LEFT JOIN public.staff_meal_report_group_memberships m ON m.bu_code=d.bu_code AND m.department_code=d.department_code AND m.valid_to IS NULL
 LEFT JOIN public.staff_meal_report_groups g ON g.bu_code=m.bu_code AND g.group_code=m.group_code AND g.is_active
 LEFT JOIN public.staff_meal_registrations l ON l.bu_code=d.bu_code AND l.department_code=d.department_code AND l.meal_date=p_date AND l.meal_type='LUNCH'
 LEFT JOIN public.staff_meal_registrations t ON t.bu_code=d.bu_code AND t.department_code=d.department_code AND t.meal_date=p_date AND t.meal_type='DINNER'
 WHERE d.bu_code=p_bu AND d.is_active AND d.staff_meals_enabled AND b.is_active AND b.staff_meals_enabled
 ), grouped AS (
 SELECT label,group_key,ordering,sum(coalesce(lunch,0)) lunch,sum(coalesce(dinner,0)) dinner,count(*) FILTER(WHERE lunch IS NULL)+count(*) FILTER(WHERE dinner IS NULL) missing
 FROM rows GROUP BY label,group_key,ordering)
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object('label',label,'lunch',lunch,'dinner',dinner,'missing',missing) ORDER BY ordering,label),'[]'),
 'lunch',coalesce(sum(lunch),0),'dinner',coalesce(sum(dinner),0),'missing',coalesce(sum(missing),0),'unplanned',(SELECT count(*) FROM public.tgp_10475_meal_forecast(p_date,p_date) f WHERE f.bu_code=p_bu AND f.scheduled=0),'issues',(SELECT coalesce(sum(f.issues),0) FROM public.tgp_10475_meal_forecast(p_date,p_date) f WHERE f.bu_code=p_bu)) FROM grouped
$$;
CREATE FUNCTION public.tgp_10475_meal_read(a text,p_from date,p_to date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>30 THEN RAISE EXCEPTION 'INVALID'; END IF;
 RETURN jsonb_build_object('access',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM public.tgp_10475_meal_access(a) x),'[]'),
 'rows',coalesce((SELECT jsonb_agg(to_jsonb(f)||jsonb_build_object('can_edit',x.can_edit,'registered_lunch',l.quantity,'registered_dinner',t.quantity,'lunch_revision',l.revision,'dinner_revision',t.revision))
 FROM public.tgp_10475_meal_forecast(p_from,p_to) f JOIN public.tgp_10475_meal_access(a) x USING(bu_code,department_code)
 LEFT JOIN public.staff_meal_registrations l ON l.bu_code=f.bu_code AND l.department_code=f.department_code AND l.meal_date=f.meal_date AND l.meal_type='LUNCH'
 LEFT JOIN public.staff_meal_registrations t ON t.bu_code=f.bu_code AND t.department_code=f.department_code AND t.meal_date=f.meal_date AND t.meal_type='DINNER'),'[]'),
 'audit',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.id DESC) FROM public.staff_meal_registration_audit h JOIN public.tgp_10475_meal_access(a) x USING(bu_code,department_code) WHERE h.meal_date BETWEEN p_from AND p_to),'[]'),
 'reports',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id DESC) FROM public.staff_meal_report_outbox o WHERE o.report_date BETWEEN p_from AND p_to AND EXISTS(SELECT 1 FROM public.tgp_10475_meal_access(a) x WHERE x.bu_code=o.bu_code AND x.can_report)),'[]'));
END $$;
CREATE FUNCTION public.tgp_10475_meal_save(a text,p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE c jsonb;b text;d text;dt date;m text;q integer;rev integer;old public.staff_meal_registrations%ROWTYPE;reason text;local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh';k text;payload jsonb;
BEGIN
 IF jsonb_typeof(p->'cells') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'cells')>1000 THEN RAISE EXCEPTION 'INVALID'; END IF;
 reason:=nullif(btrim(p->>'reason'),''); 
 PERFORM pg_advisory_xact_lock(10475,1);
 FOR c IN SELECT * FROM jsonb_array_elements(p->'cells') LOOP
 b:=c->>'bu_code';d:=c->>'department_code';dt:=(c->>'meal_date')::date;m:=c->>'meal_type';q:=(c->>'quantity')::integer;rev:=(c->>'revision')::integer;
 IF NOT EXISTS(SELECT 1 FROM public.tgp_10475_meal_access(a) x WHERE x.bu_code=b AND x.department_code=d AND x.can_edit) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF dt IS NULL OR dt<local_now::date OR m IS NULL OR m NOT IN ('LUNCH','DINNER') OR q IS NULL OR q NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'INVALID'; END IF;
 SELECT * INTO old FROM public.staff_meal_registrations r WHERE r.bu_code=b AND r.department_code=d AND r.meal_date=dt AND r.meal_type=m;
 IF old.revision IS DISTINCT FROM rev THEN RAISE EXCEPTION 'CONFLICT'; END IF;
 IF old.quantity IS NOT DISTINCT FROM q THEN CONTINUE; END IF;
 IF (dt-1+time '10:00')<=local_now AND reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
 INSERT INTO public.staff_meal_registrations(bu_code,department_code,meal_date,meal_type,quantity,source,updated_by) VALUES(b,d,dt,m,q,'MANUAL',a)
 ON CONFLICT(bu_code,department_code,meal_date,meal_type) DO UPDATE SET quantity=q,source='MANUAL',revision=staff_meal_registrations.revision+1,updated_by=a,updated_at=clock_timestamp();
 INSERT INTO public.staff_meal_registration_audit(bu_code,department_code,meal_date,meal_type,old_quantity,new_quantity,actor,reason) VALUES(b,d,dt,m,old.quantity,q,a,reason);
 IF EXISTS(SELECT 1 FROM public.staff_meal_report_outbox o WHERE o.kind='DAILY' AND o.bu_code=b AND o.report_date=dt) THEN
 SELECT o.kitchen_code INTO k FROM public.staff_meal_report_outbox o WHERE o.kind='DAILY' AND o.bu_code=b AND o.report_date=dt;
 payload:=public.tgp_10475_daily_payload(b,dt)||jsonb_build_object('department',d,'meal_type',m,'before',old.quantity,'after',q,'reason',reason);
 INSERT INTO public.staff_meal_report_outbox(kind,report_date,bu_code,kitchen_code,payload) VALUES('CHANGE',dt,b,k,payload);
 END IF;
 END LOOP;
END $$;
CREATE FUNCTION public.tgp_10475_meal_tick(p_now timestamptz DEFAULT clock_timestamp()) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE local_now timestamp:=p_now AT TIME ZONE 'Asia/Ho_Chi_Minh'; tomorrow date:=local_now::date+1; b record; inserted integer:=0;
BEGIN
 PERFORM pg_advisory_xact_lock(10475,1);
 IF local_now::time>=time '09:00' AND NOT EXISTS(SELECT 1 FROM public.staff_meal_job_runs WHERE job='AUTO' AND service_date=tomorrow) THEN
 WITH ins AS (
 INSERT INTO public.staff_meal_registrations(bu_code,department_code,meal_date,meal_type,quantity,source,updated_by)
 SELECT f.bu_code,f.department_code,f.meal_date,v.meal_type,v.q,'AUTO','SYSTEM:10475'
 FROM public.tgp_10475_meal_forecast(tomorrow,tomorrow) f CROSS JOIN LATERAL (VALUES('LUNCH',f.lunch),('DINNER',f.dinner)) v(meal_type,q)
 WHERE f.issues=0
 ON CONFLICT DO NOTHING RETURNING *
 ) INSERT INTO public.staff_meal_registration_audit(bu_code,department_code,meal_date,meal_type,new_quantity,actor,reason)
 SELECT bu_code,department_code,meal_date,meal_type,quantity,updated_by,'09:00 – dự kiến' FROM ins;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 INSERT INTO public.staff_meal_job_runs(job,service_date) VALUES('AUTO',tomorrow);
 END IF;
 IF local_now::time>=time '10:00' THEN
 FOR b IN SELECT u.bu_code,k.kitchen_code FROM public.business_units u LEFT JOIN public.staff_meal_bu_kitchens k ON k.bu_code=u.bu_code AND k.valid_to IS NULL WHERE u.is_active AND u.staff_meals_enabled LOOP
 INSERT INTO public.staff_meal_report_outbox(kind,report_date,bu_code,kitchen_code,payload)
 VALUES('DAILY',tomorrow,b.bu_code,b.kitchen_code,public.tgp_10475_daily_payload(b.bu_code,tomorrow))
 ON CONFLICT DO NOTHING;
 IF extract(isodow FROM local_now)=7 THEN
 INSERT INTO public.staff_meal_report_outbox(kind,report_date,bu_code,kitchen_code,payload)
 SELECT 'WEEKLY',tomorrow,b.bu_code,b.kitchen_code,jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.meal_date),'[]'))
 FROM (SELECT ds::date meal_date,coalesce(sum(coalesce(l.quantity,f.lunch)),0) lunch,coalesce(sum(coalesce(t.quantity,f.dinner)),0) dinner,
 coalesce(sum(CASE WHEN l.quantity IS NULL OR t.quantity IS NULL THEN f.issues ELSE 0 END),0) issues,
 coalesce(sum(f.scheduled),0) scheduled,
 count(*) FILTER(WHERE f.department_code IS NOT NULL AND l.quantity IS NULL)+count(*) FILTER(WHERE f.department_code IS NOT NULL AND t.quantity IS NULL) forecast_cells,
 count(l.quantity)+count(t.quantity) registered_cells
 FROM generate_series(tomorrow::timestamp,(tomorrow+6)::timestamp,interval '1 day') ds LEFT JOIN public.tgp_10475_meal_forecast(tomorrow,tomorrow+6) f ON f.meal_date=ds::date AND f.bu_code=b.bu_code
 LEFT JOIN public.staff_meal_registrations l ON l.bu_code=f.bu_code AND l.department_code=f.department_code AND l.meal_date=f.meal_date AND l.meal_type='LUNCH'
 LEFT JOIN public.staff_meal_registrations t ON t.bu_code=f.bu_code AND t.department_code=f.department_code AND t.meal_date=f.meal_date AND t.meal_type='DINNER' GROUP BY ds) w
 ON CONFLICT DO NOTHING;
 END IF;
 END LOOP;
 END IF;
 RETURN jsonb_build_object('auto_filled',inserted);
END $$;
CREATE FUNCTION public.tgp_10475_meal_claim() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE x public.staff_meal_report_outbox%ROWTYPE; chat text;
BEGIN
 UPDATE public.staff_meal_report_outbox SET status='UNCERTAIN',finished_at=clock_timestamp(),delivery_result='worker interrupted' WHERE status='SENDING' AND attempted_at<clock_timestamp()-interval '5 minutes';
 SELECT o.* INTO x FROM public.staff_meal_report_outbox o JOIN public.staff_meal_delivery_settings s USING(kitchen_code) JOIN public.staff_meal_kitchens k USING(kitchen_code)
 WHERE o.status='PENDING' AND k.is_active AND NOT EXISTS(SELECT 1 FROM public.staff_meal_report_outbox earlier WHERE earlier.bu_code=o.bu_code AND earlier.report_date=o.report_date AND earlier.id<o.id AND earlier.kind='DAILY' AND earlier.status<>'SENT')
 ORDER BY o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT chat_id INTO chat FROM public.staff_meal_delivery_settings WHERE kitchen_code=x.kitchen_code;
 UPDATE public.staff_meal_report_outbox SET status='SENDING',attempted_at=clock_timestamp() WHERE id=x.id;
 RETURN to_jsonb(x)||jsonb_build_object('chat_id',chat);
END $$;
CREATE FUNCTION public.tgp_10475_meal_finish(p_id bigint,p_status text,p_result text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_status NOT IN ('SENT','FAILED','UNCERTAIN') THEN RAISE EXCEPTION 'INVALID'; END IF;
 UPDATE public.staff_meal_report_outbox SET status=p_status,finished_at=clock_timestamp(),delivery_result=left(p_result,200) WHERE id=p_id AND status='SENDING';
END $$;
DO $$
DECLARE t text;f regprocedure;
BEGIN
 FOREACH t IN ARRAY ARRAY['staff_meal_registrations','staff_meal_registration_audit','staff_meal_delivery_settings','staff_meal_report_outbox','staff_meal_job_runs'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('GRANT SELECT,INSERT%s ON TABLE public.%I TO service_role',CASE WHEN t IN ('staff_meal_registrations','staff_meal_report_outbox','staff_meal_delivery_settings') THEN ',UPDATE' ELSE '' END,t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['staff_meal_registration_audit_id_seq','staff_meal_report_outbox_id_seq'] LOOP
 EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('GRANT USAGE ON SEQUENCE public.%I TO service_role',t);
 END LOOP;
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'tgp_10475_%' LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f);
 EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f);
 END LOOP;
END $$;
COMMIT;
