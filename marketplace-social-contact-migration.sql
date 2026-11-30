-- iShamloco marketplace: correct owner verification, public comments/likes,
-- listing activity notifications and private inquiry notifications.
-- Run this AFTER marketplace-contact-grid-migration.sql on the MAIN iShamloco project.
-- This migration does not change job applications, job comments, or provider plans.

-- Rental availability date for the new property listing form and public cards.
ALTER TABLE public.rental_properties ADD COLUMN IF NOT EXISTS available_from date;
GRANT SELECT (available_from) ON public.rental_properties TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.marketplace_listing_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_type text NOT NULL CHECK (listing_type IN ('property','car','item')),
  listing_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_type, listing_id, user_id)
);
CREATE INDEX IF NOT EXISTS marketplace_listing_likes_listing_idx
  ON public.marketplace_listing_likes(listing_type, listing_id);
ALTER TABLE public.marketplace_listing_likes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_listing_likes_public_read ON public.marketplace_listing_likes;
CREATE POLICY marketplace_listing_likes_public_read ON public.marketplace_listing_likes
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS marketplace_listing_likes_owner_insert ON public.marketplace_listing_likes;
CREATE POLICY marketplace_listing_likes_owner_insert ON public.marketplace_listing_likes
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS marketplace_listing_likes_owner_delete ON public.marketplace_listing_likes;
CREATE POLICY marketplace_listing_likes_owner_delete ON public.marketplace_listing_likes
  FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public.marketplace_listing_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.marketplace_listing_likes TO authenticated;

CREATE TABLE IF NOT EXISTS public.marketplace_listing_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_type text NOT NULL CHECK (listing_type IN ('property','car','item')),
  listing_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  comment text NOT NULL CHECK (char_length(trim(comment)) BETWEEN 2 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketplace_listing_comments_listing_idx
  ON public.marketplace_listing_comments(listing_type, listing_id, created_at);
ALTER TABLE public.marketplace_listing_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_listing_comments_public_read ON public.marketplace_listing_comments;
CREATE POLICY marketplace_listing_comments_public_read ON public.marketplace_listing_comments
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS marketplace_listing_comments_authenticated_insert ON public.marketplace_listing_comments;
CREATE POLICY marketplace_listing_comments_authenticated_insert ON public.marketplace_listing_comments
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
GRANT SELECT ON public.marketplace_listing_comments TO anon, authenticated;
GRANT INSERT ON public.marketplace_listing_comments TO authenticated;
-- Intentionally no UPDATE, DELETE, or reply table/policy for marketplace comments.

CREATE TABLE IF NOT EXISTS public.marketplace_listing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_type text NOT NULL CHECK (listing_type IN ('property','car','item')),
  listing_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('view','share')),
  event_day date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_type, listing_id, user_id, event_type, event_day)
);
ALTER TABLE public.marketplace_listing_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_listing_events_owner_insert ON public.marketplace_listing_events;
CREATE POLICY marketplace_listing_events_owner_insert ON public.marketplace_listing_events
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
GRANT INSERT ON public.marketplace_listing_events TO authenticated;
REVOKE ALL ON public.marketplace_listing_events FROM anon;

-- Resolve the actual owner from the authoritative listing table, not from the
-- owner_id value supplied by the browser. Reject events on missing/unpublished listings.
CREATE OR REPLACE FUNCTION public.marketplace_listing_owner(p_type text, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_status text;
BEGIN
  IF p_type = 'property' THEN
    SELECT owner_id,status INTO v_owner,v_status FROM public.rental_properties WHERE id=p_id;
  ELSIF p_type = 'car' THEN
    SELECT owner_id,status INTO v_owner,v_status FROM public.car_listings WHERE id=p_id;
  ELSIF p_type = 'item' THEN
    SELECT owner_id,status INTO v_owner,v_status FROM public.marketplace_listings WHERE id=p_id;
  ELSE
    RAISE EXCEPTION 'Invalid marketplace listing type.';
  END IF;
  IF v_owner IS NULL OR v_status <> 'published' THEN RAISE EXCEPTION 'This listing is not available.'; END IF;
  RETURN v_owner;
END; $$;

CREATE OR REPLACE FUNCTION public.notify_marketplace_listing_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_title text; v_actor text; v_body text;
BEGIN
  v_owner := public.marketplace_listing_owner(NEW.listing_type, NEW.listing_id);
  IF v_owner = NEW.user_id THEN RETURN NEW; END IF;
  IF NEW.listing_type='property' THEN SELECT title INTO v_title FROM public.rental_properties WHERE id=NEW.listing_id;
  ELSIF NEW.listing_type='car' THEN SELECT title INTO v_title FROM public.car_listings WHERE id=NEW.listing_id;
  ELSE SELECT title INTO v_title FROM public.marketplace_listings WHERE id=NEW.listing_id; END IF;
  SELECT coalesce(full_name,'A member') INTO v_actor FROM public.profiles WHERE id=NEW.user_id;
  IF TG_TABLE_NAME='marketplace_listing_likes' THEN
    v_body := coalesce(v_actor,'A member') || ' liked your listing: ' || coalesce(v_title,'Marketplace listing');
  ELSIF TG_TABLE_NAME='marketplace_listing_comments' THEN
    v_body := coalesce(v_actor,'A member') || ' commented on your listing: ' || coalesce(v_title,'Marketplace listing');
  ELSIF NEW.event_type='share' THEN
    v_body := coalesce(v_actor,'A member') || ' shared your listing: ' || coalesce(v_title,'Marketplace listing');
  ELSE
    v_body := coalesce(v_actor,'A member') || ' viewed your listing: ' || coalesce(v_title,'Marketplace listing');
  END IF;
  INSERT INTO public.notifications(user_id,body,read) VALUES(v_owner,left(v_body,500),false);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS marketplace_listing_like_notify ON public.marketplace_listing_likes;
CREATE TRIGGER marketplace_listing_like_notify AFTER INSERT ON public.marketplace_listing_likes
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_listing_activity();
DROP TRIGGER IF EXISTS marketplace_listing_comment_notify ON public.marketplace_listing_comments;
CREATE TRIGGER marketplace_listing_comment_notify AFTER INSERT ON public.marketplace_listing_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_listing_activity();
DROP TRIGGER IF EXISTS marketplace_listing_event_notify ON public.marketplace_listing_events;
CREATE TRIGGER marketplace_listing_event_notify AFTER INSERT ON public.marketplace_listing_events
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_listing_activity();

-- Send a private-inquiry notification to the listing owner. The existing
-- validation trigger still enforces active Lite/Pro membership and ownership.
CREATE OR REPLACE FUNCTION public.notify_marketplace_inquiry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor text;
BEGIN
  SELECT coalesce(full_name,'A member') INTO v_actor FROM public.profiles WHERE id=NEW.buyer_id;
  INSERT INTO public.notifications(user_id,body,read)
  VALUES(NEW.seller_id,left(v_actor || ' sent you a private inquiry about: ' || NEW.listing_title,500),false);
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS marketplace_inquiry_notify_seller ON public.marketplace_inquiries;
CREATE TRIGGER marketplace_inquiry_notify_seller AFTER INSERT ON public.marketplace_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_inquiry();

-- Rebuild the existing validation function with an explicit authenticated-user
-- check. The authoritative owner is still read from the database tables.
CREATE OR REPLACE FUNCTION public.validate_marketplace_inquiry_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actual_owner uuid; actual_title text; actual_status text;
BEGIN
  IF auth.uid() IS NULL OR NEW.buyer_id <> auth.uid() THEN
    RAISE EXCEPTION 'Sign in with the account sending this inquiry.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.subscriptions s WHERE s.user_id=NEW.buyer_id
      AND s.expires_at>now()
      AND (lower(coalesce(s.plan,'')) LIKE '%lite%' OR lower(coalesce(s.plan,'')) LIKE '%light%' OR lower(coalesce(s.plan,'')) LIKE '%pro%')
  ) THEN RAISE EXCEPTION 'An active Lite or Pro membership is required to contact marketplace sellers.'; END IF;
  IF NEW.listing_type='property' THEN
    SELECT owner_id,title,status INTO actual_owner,actual_title,actual_status FROM public.rental_properties WHERE id=NEW.listing_id;
  ELSIF NEW.listing_type='car' THEN
    SELECT owner_id,title,status INTO actual_owner,actual_title,actual_status FROM public.car_listings WHERE id=NEW.listing_id;
  ELSIF NEW.listing_type='item' THEN
    SELECT owner_id,title,status INTO actual_owner,actual_title,actual_status FROM public.marketplace_listings WHERE id=NEW.listing_id;
  ELSE RAISE EXCEPTION 'Invalid marketplace listing type.'; END IF;
  IF actual_owner IS NULL OR actual_status<>'published' THEN RAISE EXCEPTION 'This listing is not available for contact.'; END IF;
  IF actual_owner<>NEW.seller_id THEN RAISE EXCEPTION 'The seller does not own this listing.'; END IF;
  IF NEW.buyer_id=actual_owner THEN RAISE EXCEPTION 'You cannot contact yourself about your own listing.'; END IF;
  NEW.listing_title:=actual_title;
  RETURN NEW;
END; $$;

-- Avoid a duplicate view/share notification if a user opens or shares the same
-- listing repeatedly on the same day; likes and comments notify on each action.

REVOKE ALL ON FUNCTION public.marketplace_listing_owner(text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_marketplace_listing_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_marketplace_inquiry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_marketplace_inquiry_owner() FROM PUBLIC, anon, authenticated;
