iShamloco — Green Theme Feature Update
Build date: 29 November 2026 — combined Explore, rental and posting update

CONTENTS
- index.html                 Main marketplace app
- admin.html                 Administrator dashboard
- supabase-migration.sql     Existing migrations plus new iShamloco features
- sw.js                      Updated service worker/cache version
- manifest.webmanifest       PWA manifest
- brand-logo.svg             New iShamloco logo
- icon-192.png / icon-512.png PWA icons
- assets/banner-01.webp through banner-10.webp custom Explore category artwork

WHAT CHANGED
1. Rebranded the app and admin dashboard to iShamloco (lowercase initial i), with a custom forest-green logo.
2. Reworked the mobile header into two rows: logo/menu, then Home, Inbox, Notifications and Search custom icons.
3. Built a ten-category illustrated Explore gallery, with a large featured tile, four compact tiles and five additional swipeable banners.
4. Expanded the Service Providers directory with qualifications and experience fields for plumbers, electricians, graphic designers, cleaners, security, DSTV installers and other skilled professionals. New listings enter pending review.
5. Added signup onboarding preferences and a Recommended tab on the member profile, plus preference editing in profile settings.
6. Added Contact Us with clearly marked temporary placeholders: +260 000 000 000, hello@ishamloco.com, Zambia, placeholder support hours and social links.
7. Added a general Report a Problem / Scam form and expanded job-report details for the administrator Reports queue.
8. Added an admin Posts tab to review and delete member photo posts. The existing Jobs tab already supports deleting job posts.
9. Changed individual applications to one free first application, then K1.00 per individual application. The first-free rule is checked and enforced by a database function to prevent concurrent first-free submissions.
10. Preserved the existing green/forest visual theme and the existing core marketplace workflows, including login, job posting, profiles, inbox, notifications, likes, comments, job applications, subscriptions and admin payments.

DEPLOYMENT
1. Back up the current live files before replacing anything.
2. Open Supabase SQL Editor and run the complete supabase-migration.sql file included here. The file includes the previously supplied migrations plus the new iShamloco additions. Run it before deploying the new frontend/admin files.
3. Upload/replace index.html, admin.html, sw.js and manifest.webmanifest in the same hosting root. Also upload brand-logo.svg, icon-192.png, icon-512.png and the complete assets/ folder (all ten banner images).
4. Keep the existing Supabase project URL and publishable anon key. No service-role key is included or required in the browser.
5. After deployment, hard-refresh the site or close/reopen the installed PWA so the updated service-worker cache is used.

IMPORTANT NOTES
- Contact information is placeholder data and must be replaced before public launch.
- The first free application is available to an account with no previous job applications recorded. Existing accounts that already have an application history will not receive a retroactive free application.
- K1 payments continue through the existing manual mobile-money reference submission and administrator verification flow.
- Service-provider listings are hidden from the public directory until an administrator approves them.
- Admin-only moderation functions reuse the existing Supabase admin_stats authorization gate.
- The code was syntax-checked locally. No live Supabase migration, browser session, payment, or end-to-end production test was run in this environment. Test the new SQL and flows in a staging/preview deployment before replacing production.


COMBINED UPDATE DETAILS
- Explore now has ten illustrated category tiles; the first five form the featured mobile gallery and the remaining five scroll horizontally. Each tile opens its corresponding listing view.
- National active opportunity value and active-job count are compact metrics on Explore; they are no longer shown on Home.
- Home location chips filter by All Zambia, province, virtual, or individual district/city.
- Service provider profiles support qualifications and experience; new profiles require admin approval.
- Homes for Rent uses its own homes_for_rent table and is not included in jobs/Home/ordinary Explore feeds. Rental listings require admin approval before appearing publicly.
- Home has separate Post a Job and Post a House for Rent buttons; both open the shared three-choice posting sheet.
- Job type is Official, Casual or Virtual. Physical jobs can require travel to the location or a worker based nearby, with an optional neighbourhood. Virtual jobs hide physical location inputs.
- The dropdown includes Settings and Log out; removed the Posted Job, Inbox Messages and Admin Panel menu entries.

DATABASE MIGRATION
Run the complete supabase-migration.sql file before deploying the frontend. It adds service-provider credential fields, job neighbourhood fields and the separate homes_for_rent table with owner/public RLS and admin moderation RPCs. Rental listings remain pending until an administrator approves them using admin_review_rental_home; use admin_list_rental_homes() to inspect submissions.

TEST LIMITATION
Frontend JavaScript is syntax-checked locally. No live Supabase migration, production browser session, provider moderation, rental moderation, or end-to-end posting test was run. Apply the migration in Supabase and verify the workflows in a staging deployment first.
