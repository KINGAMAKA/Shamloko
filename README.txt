SHAMLOKO — NEO MARKETPLACE UI REFRESH
Build: 2026-11-29

CONTENTS
- index.html: complete existing SHAMLOKO frontend with Neo Marketplace visual theme.
- sw.js: service worker with refreshed cache version.
- manifest.webmanifest: installable PWA manifest.
- icon-192.png / icon-512.png: application icons.
- supabase-migration.sql: latest database migration supplied with the source files.

IMPORTANT PRESERVATION NOTE
This update is a visual-only redesign. Existing application JavaScript, Supabase URL/key, database queries, authentication, event handlers, routes, page structure, job posting/application workflows, profile interactions and button actions were retained. The visual layer was updated to the Neo Marketplace aesthetic (off-white surfaces, navy typography, electric blue/violet accents, refined cards, spacing and subtle motion).

DEPLOYMENT
1. Back up the currently deployed SHAMLOKO files.
2. Upload the contents of this folder to the same hosting root, replacing the previous index.html and sw.js and adding the manifest and icons.
3. Do not change the Supabase project or environment settings.
4. The included SQL file is the migration delivered with the latest source upload. If it has already been run successfully in Supabase, do not run it again unnecessarily. If it has not been run, review and run it once in the Supabase SQL Editor before deploying, as required by the source README.
5. After deployment, open SHAMLOKO in a private/incognito tab or clear the site's cached data once if an old visual version remains.

NOTES
- Supabase JavaScript is loaded from jsDelivr, so a network connection is required.
- The UI uses Google Fonts with system-font fallbacks.
- No SHAMLOKO BOOST files, schema, or features are included. This is the main SHAMLOKO marketplace.
