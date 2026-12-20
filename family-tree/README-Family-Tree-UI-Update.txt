FAMILY TREE — SHAMLOKO UI / ACCOUNT VISIBILITY UPDATE

FILES
- index.html
- app.js
- family-tree-supabase-v2.sql (same migration as the previous V2 package)

WHAT THIS UPDATE CHANGES
1. Adds a fixed bottom navigation with four simple buttons: About, Profile, Invite, and Log out.
2. Profile shows the signed-in Shamloko email, account UUID, family-network ID, and whether the app has completed its Supabase network load.
3. Invite creates a link for the currently selected family profile using the existing ft_v2_create_invite RPC.
4. About explains the purpose and view/contribute distinction.
5. Tapping the currently highlighted central sibling/profile card opens the basic-information pop-up. Tapping the photo itself also opens it. Tapping another sibling still changes the selected person.
6. Existing Version 7 family layout and green/gold styling are retained.

INSTALL
Upload index.html and app.js together to the existing Family Tree folder in the Shamloko GitHub repository. Keep the Supabase JS CDN script in index.html. The SQL migration from V2 must already have been run in the same Shamloko Supabase project; do not run it again if it has already completed successfully.

HOW TO CHECK WHICH ACCOUNT IS SIGNED IN
Open the Family Tree and tap Profile in the bottom bar. The page displays the signed-in email and account ID. I cannot infer the exact account email from a screenshot that does not show the Profile page.

HOW TO CHECK CLOUD CONNECTION
In Profile, look for the cloud status. “Synced to Supabase” means the most recent save RPC completed successfully; “Connected — syncing” means the network loaded and a save is pending. “Sync failed” means the save returned an error. It is not a substitute for a two-device sync test: make a small edit, wait for the save, then refresh on another signed-in device/browser.

IMPORTANT
This update does not change the database schema or credentials. It uses the same Shamloko Supabase project configured in app.js. The live account/session and invitation flow still need to be verified in the deployed site.
