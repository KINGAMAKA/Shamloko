-- iShamloco admin dashboard + automatic publishing migration
-- Run in Supabase SQL Editor for the MAIN iShamloco project.
-- This does not change membership plans or payment verification.

-- Allow members to publish their own car and Buy & Sell listings immediately.
ALTER TABLE public.car_listings ALTER COLUMN status SET DEFAULT 'published';
ALTER TABLE public.marketplace_listings ALTER COLUMN status SET DEFAULT 'published';
ALTER TABLE public.rental_properties ALTER COLUMN status SET DEFAULT 'published';
ALTER TABLE public.service_providers ALTER COLUMN status SET DEFAULT 'active';

-- Remove existing INSERT policies on these listing tables so old pending-only
-- policies cannot conflict with the new immediate-publish rules.
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname='public'
      AND tablename IN ('car_listings','marketplace_listings','rental_properties','service_providers')
      AND cmd='INSERT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',p.policyname,p.schemaname,p.tablename);
  END LOOP;
END $$;

CREATE POLICY car_listings_member_publish
ON public.car_listings FOR INSERT TO authenticated
WITH CHECK (owner_id=auth.uid() AND status='published');

CREATE POLICY marketplace_listings_member_publish
ON public.marketplace_listings FOR INSERT TO authenticated
WITH CHECK (owner_id=auth.uid() AND status='published');

CREATE POLICY rental_properties_member_publish
ON public.rental_properties FOR INSERT TO authenticated
WITH CHECK (owner_id=auth.uid() AND status='published');

CREATE POLICY service_providers_member_publish
ON public.service_providers FOR INSERT TO authenticated
WITH CHECK (owner_id=auth.uid() AND status='active');

-- Dashboard statistics are calculated server-side and are admin-only.
CREATE OR REPLACE FUNCTION public.admin_overview_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_users BIGINT;
  v_month BIGINT;
  v_30d BIGINT;
  v_verified BIGINT;
  v_jobs BIGINT;
  v_active_jobs BIGINT;
  v_properties BIGINT;
  v_providers BIGINT;
  v_cars BIGINT;
  v_market BIGINT;
  v_profile_posts BIGINT;
  v_published BIGINT;
  v_pending BIGINT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not admin'; END IF;

  SELECT count(*),
         count(*) FILTER (WHERE created_at >= date_trunc('month',now())),
         count(*) FILTER (WHERE created_at >= now()-interval '30 days'),
         count(*) FILTER (WHERE verification_status='verified')
    INTO v_users,v_month,v_30d,v_verified
  FROM public.profiles;

  SELECT count(*),count(*) FILTER (WHERE status IN ('published','applications_open'))
    INTO v_jobs,v_active_jobs FROM public.jobs;
  SELECT count(*) INTO v_properties FROM public.rental_properties WHERE status='published';
  SELECT count(*) INTO v_providers FROM public.service_providers WHERE status='active';
  SELECT count(*) INTO v_cars FROM public.car_listings WHERE status='published';
  SELECT count(*) INTO v_market FROM public.marketplace_listings WHERE status='published';
  SELECT count(*) INTO v_profile_posts FROM public.profile_posts;

  v_published := v_jobs + v_properties + v_providers + v_cars + v_market + v_profile_posts;

  SELECT
    (SELECT count(*) FROM public.application_payment_requests WHERE status='pending') +
    (SELECT count(*) FROM public.subscription_requests WHERE status='pending') +
    (SELECT count(*) FROM public.provider_subscription_requests WHERE status='pending')
  INTO v_pending;

  RETURN jsonb_build_object(
    'total_users',v_users,
    'users_this_month',v_month,
    'users_30d',v_30d,
    'verified_users',v_verified,
    'jobs',v_jobs,
    'active_jobs',v_active_jobs,
    'properties',v_properties,
    'providers',v_providers,
    'cars',v_cars,
    'marketplace_items',v_market,
    'published_items',v_published,
    'pending_payments',v_pending
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_overview_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_overview_stats() TO authenticated;

-- Admin-only removal functions. Routine publishing no longer needs admin review.
CREATE OR REPLACE FUNCTION public.admin_delete_rental_property(p_property UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not admin'; END IF;
  DELETE FROM public.rental_properties WHERE id=p_property;
END; $$;
CREATE OR REPLACE FUNCTION public.admin_delete_car_listing(p_listing UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not admin'; END IF;
  DELETE FROM public.car_listings WHERE id=p_listing;
END; $$;
CREATE OR REPLACE FUNCTION public.admin_delete_marketplace_listing(p_listing UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not admin'; END IF;
  DELETE FROM public.marketplace_listings WHERE id=p_listing;
END; $$;
CREATE OR REPLACE FUNCTION public.admin_delete_service_provider(p_provider UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not admin'; END IF;
  DELETE FROM public.service_providers WHERE id=p_provider;
END; $$;

REVOKE ALL ON FUNCTION public.admin_delete_rental_property(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_car_listing(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_marketplace_listing(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_service_provider(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_rental_property(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_car_listing(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_marketplace_listing(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_service_provider(UUID) TO authenticated;

-- Existing pending listings are made visible immediately as part of the transition.
UPDATE public.car_listings SET status='published',updated_at=now() WHERE status='pending';
UPDATE public.marketplace_listings SET status='published',updated_at=now() WHERE status='pending';
UPDATE public.rental_properties SET status='published' WHERE status='pending';
UPDATE public.service_providers SET status='active' WHERE status='pending';
INSERT INTO public.provider_subscriptions(owner_id)
SELECT DISTINCT owner_id FROM public.service_providers
ON CONFLICT(owner_id) DO NOTHING;
