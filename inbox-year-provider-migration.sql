-- iShamloco December inbox badge + flexible car year field.
-- Run this once in Supabase SQL Editor on the MAIN iShamloco project.
-- This migration does not alter job-application permissions, membership plans,
-- provider subscriptions, listing ownership, or the existing messages table.

-- 1) Store when each member last opened their inbox. The website uses this
-- timestamp to calculate the number of newly received messages/applications.
CREATE TABLE IF NOT EXISTS public.inbox_last_seen (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z'
);

ALTER TABLE public.inbox_last_seen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inbox_last_seen_self_access ON public.inbox_last_seen;
CREATE POLICY inbox_last_seen_self_access
  ON public.inbox_last_seen
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.inbox_last_seen TO authenticated;

-- 2) Car year accepts text such as 2012, 1998, Classic, Vintage, etc.
-- Existing numeric years are preserved as text.
ALTER TABLE public.car_listings
  DROP CONSTRAINT IF EXISTS car_listings_year_check;
ALTER TABLE public.car_listings
  ALTER COLUMN year TYPE text USING year::text;

