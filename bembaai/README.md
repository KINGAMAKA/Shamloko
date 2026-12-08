# Bemba AI — Starter v0.1

A standalone, mobile-first Bemba conversation and dictionary prototype. No Gemini or paid AI API is required.

## What works
- Local starter dictionary and phrase library.
- Basic phrase matching in the conversation screen.
- Search and category filters.
- Browser speech playback where supported (not guaranteed to sound like a native Bemba speaker).
- Supabase read of published words/phrases.
- Supabase contribution submission (pending review).
- Basic PWA service worker.

## Important language-quality note
The included entries are a starter seed, not a complete or fully verified dictionary. Bemba has regional and Town Bemba variation. Have fluent speakers review entries before publishing them as authoritative. Do not describe the matching engine as a generative AI model.

## Install on GitHub/Vercel
1. Create a new GitHub repository, e.g. `bemba-ai`.
2. Extract this ZIP and upload all files to the repository root.
3. Import the repository into Vercel and deploy as a static site.
4. The app works locally without Supabase, using its bundled starter content.

## Connect Supabase
1. In the Supabase project SQL Editor, run `schema.sql`.
2. Copy your project URL and publishable/anon key from Project Settings > API.
3. Put them in `config.js`:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
4. Commit and redeploy.
5. Never use a `service_role` key in browser code.

The tables are named `bemba_words`, `bemba_phrases`, and `bemba_contributions`. They are separate from Shamloko and Boost tables. RLS is enabled. Public users can read only published words/phrases and submit pending contributions.

## Publishing entries
For this starter, add reviewed words/phrases through the Supabase Table Editor and set `status` to `published`. Keep unreviewed suggestions in `bemba_contributions`. A secure admin workflow can be added later.

## Speech
The speaker button uses the browser's SpeechSynthesis API. The browser may not have a Bemba voice; in that case it falls back to an available Zambian/English voice. This can sound like English pronunciation. It is a temporary playback feature, not the Meta MMS model.

## Later integration into Shamloko
Keep this as a separate deployment first. Once stable, link it from Shamloko Official Services using its deployed URL. Do not copy its tables into Boost or alter existing Shamloko tables.
