# Family Tree — Fresh Build

A single mobile-first website with a modular JavaScript codebase and Supabase cloud storage.

## Included
- `index.html` — the only website entry point.
- `app.js` — application coordinator.
- `css/family-tree.css` — preserved dark green / gold visual language and three-band layout.
- `js/core/relationships.js` — explicit relationship queries.
- `js/services/supabase.js` — Supabase connection.
- `js/services/data.js` — cloud data operations.
- `js/ui/render.js` — family-band rendering.
- `sql/setup.sql` — fresh FT3 database setup.

## Install
1. Open your Supabase project and go to **SQL Editor**.
2. Open `sql/setup.sql`, copy the complete contents, paste into SQL Editor, and run it once.
3. Upload the contents of this folder to a new GitHub repository or a new folder in your existing repository. Keep the folder structure unchanged.
4. Enable **Email** sign-in in Supabase Authentication. For a simple first test, you can temporarily turn off email confirmation; turn it back on for production.
5. Publish the folder using GitHub Pages or another static host. Open `index.html` through the published site (ES modules do not work reliably from a local `file://` URL).
6. Sign up with an email and password. The app creates a new family network automatically. Press **Add family** to add the first person.

## Important database notes
- This setup creates new `ft3_*` tables and the `ft3-photos` storage bucket.
- It does not drop or alter the previous `ft_*` tables or their data.
- Family people are not login accounts.
- A child is linked to the exact parent selected. Spouse relationships do not automatically create parent-child links.
- Invitation links submit an access request. The network owner approves or declines requests under **Manage → Review access requests**. Approved recipients reopen the same invitation link to enter the network as viewers.
- Photo uploads are limited to 5 MB and JPEG, PNG, or WebP.

## First release limitations
This is a clean functional foundation, not a claim that every future family-tree feature is complete. It currently supports profiles, direct parents, children, siblings, spouses/partners, photos, cloud sync through Supabase, invitations and owner approval. It does not yet include advanced event timelines, multiple relationship labels (adoption/step-parent), profile claiming, audit history, or an extended-family genealogy browser.
