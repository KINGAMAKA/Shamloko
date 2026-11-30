-- iShamloco marketplace details, private seller inquiries and contact privacy
-- Run once in Supabase SQL Editor on the MAIN iShamloco project.
-- This does not alter job applications or service-provider subscriptions.

-- 1) Store private messages from Lite/Pro members to listing owners.
CREATE TABLE IF NOT EXISTS public.marketplace_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_type text NOT NULL CHECK (listing_type IN ('property','car','item')),
  listing_id uuid NOT NULL,
  listing_title text NOT NULL,
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 2 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_inquiries_not_self CHECK (buyer_id <> seller_id)
);

CREATE INDEX IF NOT EXISTS marketplace_inquiries_buyer_created_idx
  ON public.marketplace_inquiries (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_inquiries_seller_created_idx
  ON public.marketplace_inquiries (seller_id, created_at DESC);

ALTER TABLE public.marketplace_inquiries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_inquiries_participant_read ON public.marketplace_inquiries;
CREATE POLICY marketplace_inquiries_participant_read
  ON public.marketplace_inquiries FOR SELECT TO authenticated
  USING (buyer_id = auth.uid() OR seller_id = auth.uid());
DROP POLICY IF EXISTS marketplace_inquiries_buyer_insert ON public.marketplace_inquiries;
CREATE POLICY marketplace_inquiries_buyer_insert
  ON public.marketplace_inquiries FOR INSERT TO authenticated
  WITH CHECK (buyer_id = auth.uid() AND buyer_id <> seller_id);

GRANT SELECT, INSERT ON public.marketplace_inquiries TO authenticated;
REVOKE ALL ON public.marketplace_inquiries FROM anon;

-- Replies are available to either participant after an inquiry has been opened.
CREATE TABLE IF NOT EXISTS public.marketplace_inquiry_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id uuid NOT NULL REFERENCES public.marketplace_inquiries(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 2 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketplace_inquiry_replies_thread_idx
  ON public.marketplace_inquiry_replies (inquiry_id, created_at);
ALTER TABLE public.marketplace_inquiry_replies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_inquiry_replies_participant_read ON public.marketplace_inquiry_replies;
CREATE POLICY marketplace_inquiry_replies_participant_read
  ON public.marketplace_inquiry_replies FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.marketplace_inquiries i
                 WHERE i.id = inquiry_id AND (i.buyer_id = auth.uid() OR i.seller_id = auth.uid())));
DROP POLICY IF EXISTS marketplace_inquiry_replies_participant_insert ON public.marketplace_inquiry_replies;
CREATE POLICY marketplace_inquiry_replies_participant_insert
  ON public.marketplace_inquiry_replies FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.marketplace_inquiries i
    WHERE i.id = inquiry_id AND (i.buyer_id = auth.uid() OR i.seller_id = auth.uid())
  ));
GRANT SELECT, INSERT ON public.marketplace_inquiry_replies TO authenticated;
REVOKE ALL ON public.marketplace_inquiry_replies FROM anon;

-- 2) Validate that an inquiry really targets the owner of a published listing.
CREATE OR REPLACE FUNCTION public.validate_marketplace_inquiry_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actual_owner uuid;
  actual_title text;
  actual_status text;
BEGIN
  -- Enforce the Lite/Pro requirement server-side; client checks are only UX.
  IF NOT EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = NEW.buyer_id
      AND s.expires_at > now()
      AND (lower(coalesce(s.plan, '')) LIKE '%lite%'
           OR lower(coalesce(s.plan, '')) LIKE '%light%'
           OR lower(coalesce(s.plan, '')) LIKE '%pro%')
  ) THEN
    RAISE EXCEPTION 'An active Lite or Pro membership is required to contact marketplace sellers.';
  END IF;

  IF NEW.listing_type = 'property' THEN
    SELECT owner_id, title, status INTO actual_owner, actual_title, actual_status
      FROM public.rental_properties WHERE id = NEW.listing_id;
  ELSIF NEW.listing_type = 'car' THEN
    SELECT owner_id, title, status INTO actual_owner, actual_title, actual_status
      FROM public.car_listings WHERE id = NEW.listing_id;
  ELSE
    SELECT owner_id, title, status INTO actual_owner, actual_title, actual_status
      FROM public.marketplace_listings WHERE id = NEW.listing_id;
  END IF;

  IF actual_owner IS NULL OR actual_status <> 'published' THEN
    RAISE EXCEPTION 'This listing is not available for contact.';
  END IF;
  IF actual_owner <> NEW.seller_id THEN
    RAISE EXCEPTION 'The seller does not own this listing.';
  END IF;
  IF NEW.buyer_id = actual_owner THEN
    RAISE EXCEPTION 'You cannot contact yourself about your own listing.';
  END IF;
  -- Always use the current listing title rather than trusting client input.
  NEW.listing_title := actual_title;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_inquiry_validate_owner ON public.marketplace_inquiries;
CREATE TRIGGER marketplace_inquiry_validate_owner
  BEFORE INSERT ON public.marketplace_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.validate_marketplace_inquiry_owner();

-- 3) Keep phone numbers private from public marketplace browsing.
-- The app only needs the following public listing columns to render cards/details.
-- Admin routines that use SECURITY DEFINER continue to work as before.
REVOKE SELECT ON public.car_listings FROM anon, authenticated;
GRANT SELECT (id, owner_id, listing_type, title, description, make, model, year,
              budget_zmw, price_zmw, district_id, photo_urls, status, created_at, updated_at)
  ON public.car_listings TO anon, authenticated;

REVOKE SELECT ON public.marketplace_listings FROM anon, authenticated;
GRANT SELECT (id, owner_id, category, title, description, price_zmw, condition,
              district_id, photo_urls, status, created_at, updated_at)
  ON public.marketplace_listings TO anon, authenticated;

-- Rental-property contact details are not selected by the app. Grant only the
-- public listing fields required by the catalogue and detail pop-up.
REVOKE SELECT ON public.rental_properties FROM anon, authenticated;
GRANT SELECT (id, owner_id, title, description, rent_zmw, bedrooms, bathrooms,
              property_type, listing_type, district_id, neighbourhood,
              payment_period, furnished, photo_urls, status, created_at)
  ON public.rental_properties TO anon, authenticated;

-- End of iShamloco marketplace contact/grid migration.
