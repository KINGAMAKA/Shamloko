FAMILY TREE V2 — SHAMLOKO SUPABASE INTEGRATION

Files:
- index.html
- app.js
- family-tree-supabase-v2.sql

IMPORTANT SETUP
1. Open the existing Shamloko Supabase project (the app is configured to use the same Supabase URL and publishable/anon key as the main Shamloko site).
2. Open SQL Editor in Supabase.
3. Paste and run the entire family-tree-supabase-v2.sql file.
4. Upload index.html and app.js together into the existing Family Tree folder in the Shamloko GitHub repository. Keep them in the same folder; app.js is loaded relatively as ./app.js.
5. Open the Family Tree URL. Sign in with an existing Shamloko account or create a new Shamloko account.

BEHAVIOUR
- A new account receives a blank tree with its own profile.
- Existing Shamloko authentication is reused; there is no separate Family Tree password/account.
- Existing local Family Tree data on the same device is imported into the first cloud network when available.
- Profile page creates a seven-day, single-use invite link for the currently selected profile.
- Invite link viewers can view the family tree without signing in.
- To contribute, invitees sign in/create a Shamloko account; the invited placeholder profile is updated to the name they enter and linked to their auth user. They become an editor.
- All family data is stored in the new ft_v2_* Supabase tables as JSONB. Existing ft_* tables are not modified.
- No NRC or other sensitive identity fields are requested or displayed.

TEST FLOW
A. Run the SQL migration first.
B. Open Family Tree in a private/incognito browser and create a new account. Verify a blank tree appears.
C. Add a person as a placeholder relative, then open Profile > Create family invitation link.
D. Open the link in another browser/device. Verify the family tree is visible without signing in and edits are unavailable.
E. Sign up with a different display name (e.g. Mark) or sign in and enter the preferred name in the Full name field. Verify the invited placeholder changes to that name and can be edited.
F. Return to the first account and verify the new name and edits sync from Supabase.

NOTE
The SQL migration is required before cloud sign-in/network creation can complete. The code is syntax-checked, but the live Supabase SQL migration and two-account invite test still need to be run in your project. The current app uses the existing Shamloko Supabase Auth project and public client key; it does not use a service-role key.
