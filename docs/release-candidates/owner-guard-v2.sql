-- Candidate only: this is deliberately outside supabase/migrations.
-- Review actual production schema, ownerless organisations, client policies,
-- parent UPDATE triggers and rollback before separate deployment approval.
-- The Test trigger depends on organisations.updated_at, which production lacks.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $preflight$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.organisation_members'::regclass AND NOT tgisinternal AND tgname='keep_restaurant_owner') THEN
   RAISE EXCEPTION 'Existing owner guard: review before replacing';
 END IF;
 IF EXISTS (SELECT 1 FROM public.organisations o WHERE NOT EXISTS
    (SELECT 1 FROM public.organisation_members m WHERE m.organisation_id=o.id AND m.role='owner')) THEN
   RAISE EXCEPTION 'An organisation lacks an owner: reconcile approved mappings before rollout';
 END IF;
END
$preflight$;
CREATE FUNCTION private.guard_restaurant_owner_v2() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $guard$
BEGIN
 IF OLD.role='owner' AND (
      TG_OP='DELETE' OR NEW.role IS DISTINCT FROM 'owner' OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
    ) THEN
   -- Write the existing value to serialise removals through the parent row,
   -- including under repeatable-read/serializable isolation. No new timestamp
   -- column is required. If the parent is already deleted via cascade, skip.
   UPDATE public.organisations SET name=name WHERE id=OLD.organisation_id;
   IF FOUND AND NOT EXISTS (
     SELECT 1 FROM public.organisation_members WHERE organisation_id=OLD.organisation_id AND role='owner' AND id<>OLD.id
   ) THEN
     RAISE EXCEPTION 'The restaurant must keep at least one owner.' USING ERRCODE='23514';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION private.guard_restaurant_owner_v2() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_restaurant_owner BEFORE DELETE OR UPDATE ON public.organisation_members
 FOR EACH ROW EXECUTE FUNCTION private.guard_restaurant_owner_v2();
COMMIT;
