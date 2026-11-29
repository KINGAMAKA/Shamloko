iShamloco — Green Theme Feature Update
Build date: 29 November 2026

CONTENTS
- index.html                 Main marketplace app
- admin.html                 Administrator dashboard
- supabase-migration.sql     Existing migrations plus new iShamloco features
- sw.js                      Updated service worker/cache version
- manifest.webmanifest       PWA manifest
- brand-logo.svg             New iShamloco logo
- icon-192.png / icon-512.png PWA icons

WHAT CHANGED
1. Rebranded the app and admin dashboard to iShamloco (lowercase initial i), with a custom forest-green logo.
2. Reworked the mobile header into two rows: logo/menu, then Home, Inbox, Notifications and Search custom icons.
3. Rebuilt Explore's horizontal, swipeable category bar: Recommended for You, Official Jobs, Household & Errands, Service Providers, Virtual Jobs.
4. Added a Service Providers directory for garbage collection, cleaning, security, plumbing, electrical, DSTV installation and other services. New listings enter pending review; administrators can approve, reject or suspend them.
5. Added signup onboarding preferences and a Recommended tab on the member profile, plus preference editing in profile settings.
6. Added Contact Us with clearly marked temporary placeholders: +260 000 000 000, hello@ishamloco.com, Zambia, placeholder support hours and social links.
7. Added a general Report a Problem / Scam form and expanded job-report details for the administrator Reports queue.
8. Added an admin Posts tab to review and delete member photo posts. The existing Jobs tab already supports deleting job posts.
9. Changed individual applications to one free first application, then K1.00 per individual application. The first-free rule is checked and enforced by a database function to prevent concurrent first-free submissions.
10. Preserved the existing green/forest visual theme and the existing core marketplace workflows, including login, job posting, profiles, inbox, notifications, likes, comments, job applications, subscriptions and admin payments.

DEPLOYMENT
1. Back up the current live files before replacing anything.
2. Open Supabase SQL Editor and run the complete supabase-migration.sql file included here. The file includes the previously supplied migrations plus the new iShamloco additions. Run it before deploying the new frontend/admin files.
3. Upload/replace index.html, admin.html, sw.js and manifest.webmanifest in the same hosting root. Also upload brand-logo.svg, icon-192.png and icon-512.png.
4. Keep the existing Supabase project URL and publishable anon key. No service-role key is included or required in the browser.
5. After deployment, hard-refresh the site or close/reopen the installed PWA so the updated service-worker cache is used.

IMPORTANT NOTES
- Contact information is placeholder data and must be replaced before public launch.
- The first free application is available to an account with no previous job applications recorded. Existing accounts that already have an application history will not receive a retroactive free application.
- K1 payments continue through the existing manual mobile-money reference submission and administrator verification flow.
- Service-provider listings are hidden from the public directory until an administrator approves them.
- Admin-only moderation functions reuse the existing Supabase admin_stats authorization gate.
- The code was syntax-checked locally. No live Supabase migration, browser session, payment, or end-to-end production test was run in this environment. Test the new SQL and flows in a staging/preview deployment before replacing production.


UPDATE V2 — 29 NOVEMBER 2026
- Reduced the Home / Inbox / Notifications / Search header icon sizes.
- Removed the extra home heading and simplified the job composer placeholder to “Post a job opportunity”.
- Moved Zambia and local opportunity value counters to Explore in a dark green matrix-style panel.
- Removed the duplicate Explore search input; use the header Search icon.
- Removed the home location/filter chip row and now show an All Zambia feed with the member's district beside the heading.
- Tightened mobile job cards and made the home feed full-width.
- Added small partner/ad placeholder banners after every three home-feed posts.
- Added a large Recommended for You profile banner graphic and moved profile actions above the member name/username.
- Added household/errand examples beneath that Explore category and service examples beneath Service Providers.
- The Share action remains plain text without a star; the separate Save action retains its star indicator.

The ad banners are placeholders only; no advertiser or paid ad network is connected. The green matrix figures use the existing opportunity_value_national and opportunity_value_by_district views.
