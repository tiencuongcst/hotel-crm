BEGIN;

-- Existing rows are retained for review; new or updated rows must use a positive count.
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_workplace_count_positive;
ALTER TABLE public.employees ADD CONSTRAINT employees_workplace_count_positive
 CHECK (workplace_count > 0) NOT VALID;

CREATE OR REPLACE FUNCTION public.tgp_close_contracts_on_employee_departure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status IN ('NVNV','NVNN') AND NEW.termination_date IS NOT NULL
  AND (OLD.status NOT IN ('NVNV','NVNN') OR OLD.status IS NULL OR OLD.termination_date IS DISTINCT FROM NEW.termination_date) THEN
  UPDATE public.employee_contracts c
   SET contract_status='terminated',
       contract_end_date=least(c.contract_end_date,NEW.termination_date)
  WHERE c.employee_code=NEW.employee_code
   AND lower(btrim(c.contract_status))='active';
 END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.tgp_close_contracts_on_employee_departure() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS employees_close_contracts_on_departure ON public.employees;
CREATE TRIGGER employees_close_contracts_on_departure
 AFTER UPDATE OF status,termination_date ON public.employees
 FOR EACH ROW EXECUTE FUNCTION public.tgp_close_contracts_on_employee_departure();

COMMIT;

SELECT count(*) FILTER (WHERE workplace_count=0) AS legacy_zero_workplace_count
FROM public.employees;
