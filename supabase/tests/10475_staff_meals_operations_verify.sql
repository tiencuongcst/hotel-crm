-- Read-only verification after 10475 migration; does not trigger jobs or send Telegram.
WITH tables AS (
 SELECT c.relname,c.relrowsecurity,
 NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS acl
 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('staff_meal_registrations','staff_meal_registration_audit','staff_meal_delivery_settings','staff_meal_report_outbox','staff_meal_job_runs')
), funcs AS (
 SELECT p.oid,NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND has_function_privilege('service_role',p.oid,'EXECUTE') AS acl
 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'tgp_10475_%'
)
SELECT (SELECT count(*)=5 AND bool_and(relrowsecurity) FROM tables) rls_ok,
 (SELECT count(*)=5 AND bool_and(acl) FROM tables) table_acl_ok,
 (SELECT count(*)=8 AND bool_and(acl) FROM funcs) rpc_acl_ok,
 (SELECT string_agg(bu_code,', ' ORDER BY bu_code) FROM public.business_units WHERE is_active AND staff_meals_enabled) enabled_bu,
 (SELECT string_agg(bu_code||'='||kitchen_code,', ' ORDER BY bu_code) FROM public.staff_meal_bu_kitchens WHERE valid_to IS NULL) current_mapping,
 (SELECT count(*) FROM public.staff_meal_responsibilities WHERE valid_to IS NULL) current_responsibilities,
 (SELECT count(*) FROM public.staff_meal_report_group_memberships WHERE valid_to IS NULL) report_memberships,
 (SELECT count(*) FROM public.staff_meal_registrations) registration_rows,
 (SELECT count(*) FROM public.staff_meal_report_outbox) report_rows,
 (SELECT count(*) FROM public.staff_meal_delivery_settings) telegram_kitchens,
 (SELECT count(*) FROM public.staff_meal_job_runs) auto_runs;
