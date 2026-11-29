SHAMLOKO profile and posting update

Files:
- index.html: updated application frontend
- sw.js: cache version update for mobile browsers
- supabase-migration.sql: adds profile photo like and comment tables/policies

IMPORTANT: Before deploying the updated index.html, run supabase-migration.sql once in Supabase SQL Editor. This is required for photo likes and comments.

The update unifies the main-menu and profile Post a Job entry points through the same composer, includes the people-needed field and the same job details in both places, adds photo-post likes/comments, improves caption typography, and tightens feed action button sizing.
