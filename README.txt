iSHAMLOCO MAIN MARKETPLACE — COMBINED UPDATE (30 NOV 2026)

IMPORTANT: This package is for the main iShamloco marketplace only. It is not SHAMLOKO BOOST.

PACKAGE CONTENTS
- index.html: updated main app
- admin.html: admin dashboard with provider, property, car and Buy & Sell moderation
- supabase-migration.sql: additive database migration
- sw.js: updated service worker cache version
- assets/: existing Explore banner images

DEPLOYMENT ORDER
1. Back up your current GitHub repository files.
2. Open Supabase SQL Editor for the existing project and run supabase-migration.sql once. It preserves the existing Supabase URL/key and ordinary membership tables.
3. Replace index.html, admin.html and sw.js in the GitHub repository with the files in this package.
4. Upload the complete assets folder and preserve its filenames.
5. Commit/push changes, then open the app and refresh. If an old screen remains cached, close the app and reopen it.

FEATURES IN THIS UPDATE
- Smaller header navigation icons; compact Home composer.
- Removes the People You Follow feed from Home; Following feed is available on your own Profile.
- Avoids displaying an empty city opportunities card.
- Property listings support rent and sale, with valid database property types/payment periods.
- Dedicated Car marketplace (sale, hire, wanted) with member responses, and general Buy & Sell marketplace.
- Dedicated marketplaces are not included in job feeds.
- Fixes provider experience_years field mapping. Provider registration starts a one-time 30-day trial; separate Lite K9 and Pro K19 provider payment workflow.
- Admin tabs for providers, property, cars and Buy & Sell listings.
- Keeps ordinary job membership plans and pricing separate and unchanged.

NOTES
- Provider profile approval and provider subscription are separate: approval controls business legitimacy; trial/payment controls listing access. The migration creates trial records on provider registration.
- Marketplace listings are submitted as pending and require admin publication.
- Property sales reuse the legacy rent_zmw amount column for backward compatibility; the listing_type column distinguishes rent vs sale.
- Verify mobile money payments manually before approving provider subscriptions.
