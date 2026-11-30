iShamloco Admin Redesign + Automatic Publishing Update
30 November 2026

WHAT CHANGED
- Redesigned admin first screen as a compact platform overview.
- Replaced the sideways-scrolling admin tabs with a dropdown section selector.
- Dashboard shows registered users, new users this month, recent sign-ups, verified users,
  published posts/listings, jobs, properties, cars, Buy & Sell, service providers, reports
  and pending payments.
- User-submitted property, car, Buy & Sell and professional listings publish immediately.
- Existing jobs and profile posts remain on their current direct-publishing flow.
- Removed routine publish/reject approval actions from the admin listing screens.
- Admin can still remove inappropriate listings. Payment and identity verification workflows
  remain separate and are not disabled.
- Existing photos, assets, branding, Supabase URL and publishable key are preserved.

DEPLOYMENT ORDER
1. Back up the current Supabase database.
2. Open Supabase SQL Editor in the MAIN iShamloco project.
3. Paste and run admin-redesign-migration.sql.
4. Replace index.html and admin.html in the existing GitHub repository.
5. Replace sw.js as well, so mobile browsers refresh their cached files.
6. Upload all files in the assets folder from this ZIP into the existing GitHub assets folder.
7. Commit the changes and refresh the website. If the app is installed, close and reopen it
   after the service worker updates.

IMPORTANT
- Do not use this update on SHAMLOKO BOOST. It is for the main iShamloco marketplace only.
- Do not replace your Supabase project URL or publishable key.
- This migration does not turn off payment verification, identity verification, or account
  moderation. It only removes admin approval as a condition for ordinary user listings.
- The SQL migration is additive/idempotent for the objects it creates. Back up first.
