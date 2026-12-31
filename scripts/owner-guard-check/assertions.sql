DO $test$
BEGIN
 BEGIN
   UPDATE public.organisation_members SET role='member' WHERE id=11;
   RAISE EXCEPTION 'sole owner demotion succeeded';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL;
 END;
 BEGIN
   DELETE FROM public.organisation_members WHERE id=11;
   RAISE EXCEPTION 'sole owner deletion succeeded';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.organisation_members WHERE id=11 AND role<>'owner') THEN RAISE EXCEPTION 'owner lost'; END IF;
END
$test$;
DELETE FROM public.organisations WHERE id=4;
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM public.organisation_members WHERE id=41) THEN RAISE EXCEPTION 'cascade failed'; END IF;
 IF has_function_privilege('anon','private.guard_restaurant_owner_v2()','EXECUTE') OR
    has_function_privilege('authenticated','private.guard_restaurant_owner_v2()','EXECUTE') THEN
   RAISE EXCEPTION 'client execution privilege';
 END IF;
END
$test$;
SELECT 'PASS: sole-owner demotion and deletion blocked, cascade preserved, client execution revoked';
