WITH tables AS (
 SELECT unnest(ARRAY['staff_meal_report_groups','staff_meal_report_group_memberships','staff_meal_report_group_audit_logs']) AS name
), functions AS (
 SELECT unnest(ARRAY['public.tgp_10474_staff_meal_report_groups_read(text)','public.tgp_10474_staff_meal_report_groups_write(text,jsonb)']) AS sig
)
SELECT
 (SELECT bool_and(to_regprocedure(sig) IS NOT NULL) FROM functions) AS rpc_exists,
 (SELECT bool_and(has_function_privilege('service_role',sig,'EXECUTE') AND NOT has_function_privilege('anon',sig,'EXECUTE') AND NOT has_function_privilege('authenticated',sig,'EXECUTE')) FROM functions) AS rpc_acl_ok,
 (SELECT count(*)=3 AND coalesce(bool_and(c.relrowsecurity),false) FROM tables t JOIN pg_class c ON c.oid=to_regclass('public.'||t.name)) AS rls_ok,
 (SELECT bool_and(NOT has_table_privilege('anon','public.'||name,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated','public.'||name,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('service_role','public.'||name,'DELETE')) FROM tables)
 AND NOT has_table_privilege('service_role','public.staff_meal_report_group_audit_logs','UPDATE') AS table_acl_ok,
 (SELECT count(*) FROM public.staff_meal_report_groups WHERE is_active) AS active_report_groups,
 (SELECT string_agg(bu_code||'|'||group_code,', ' ORDER BY bu_code,group_code) FROM public.staff_meal_report_groups WHERE is_active) AS active_groups,
 (SELECT string_agg(bu_code||department_code,'; ' ORDER BY department_code) FROM public.staff_meal_report_group_memberships WHERE bu_code='GD' AND group_code='OFFICE' AND valid_to IS NULL) AS office_departments,
 (SELECT count(*) FROM public.staff_meal_report_group_memberships WHERE valid_to IS NULL) AS current_memberships,
 (SELECT count(*) FROM public.staff_meal_report_group_memberships a JOIN public.staff_meal_report_group_memberships b ON a.bu_code=b.bu_code AND a.department_code=b.department_code AND a.membership_id<b.membership_id AND tstzrange(a.valid_from,a.valid_to,'[)')&&tstzrange(b.valid_from,b.valid_to,'[)')) AS membership_overlaps,
 (SELECT count(*) FROM public.staff_meal_report_group_audit_logs) AS audit_rows,
 (SELECT string_agg(bu_code||'='||kitchen_code,', ' ORDER BY bu_code) FROM public.staff_meal_bu_kitchens WHERE valid_to IS NULL) AS current_kitchen_mapping,
 (SELECT count(*) FROM public.staff_meal_responsibilities WHERE valid_to IS NULL) AS current_responsibilities,
 (SELECT string_agg(bu_code,', ' ORDER BY bu_code) FROM public.business_units WHERE staff_meals_enabled) AS enabled_bu,
 (SELECT string_agg(bu_code||department_code,', ' ORDER BY bu_code||department_code) FROM public.departments WHERE NOT staff_meals_enabled) AS excluded_departments,
 (SELECT count(*) FROM public.shift_definitions WHERE is_active AND staff_meal_type='LUNCH') AS lunch_shifts,
 (SELECT count(*) FROM public.shift_definitions WHERE is_active AND staff_meal_type='DINNER') AS dinner_shifts,
 (SELECT count(*) FROM public.shift_definitions WHERE is_active AND staff_meal_type='NONE') AS no_meal_shifts,
 (SELECT count(*) FROM public.shift_definitions WHERE is_active AND staff_meal_type IS NULL) AS unconfigured_shifts;
