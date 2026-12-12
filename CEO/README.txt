AMAKA CEO OS — SHAMLOKO INSTALLATION

CONTENTS
- index.html: CEO OS dashboard application.
- README.txt: These installation notes.

GITHUB PAGES INSTALLATION
1. Open the main SHAMLOKO GitHub repository (not SHAMLOKO BOOST).
2. Upload this entire CEO folder to the repository root.
3. Keep the folder name exactly: CEO (uppercase).
4. Confirm the application file is at: CEO/index.html
5. Commit/save the changes.
6. Open the CEO dashboard at: https://YOUR-SHAMLOKO-GITHUB-PAGES-DOMAIN/CEO/

IMPORTANT CASE-SENSITIVITY NOTE
GitHub Pages paths are case-sensitive. The folder and URL must use uppercase CEO exactly as shown above.

The Supabase database schema remains lowercase `ceo`. Do not rename the database schema to uppercase. The application intentionally connects using db schema 'ceo'.

ADMIN MENU LINK
The Shamloko root admin.html should navigate to:
CEO/index.html

SECURITY AND SETUP
- This app uses the existing Shamloko Supabase project and existing Shamloko sign-in.
- Access is restricted in the app to the designated owner account.
- The lowercase `ceo` schema and its tables must already be installed and exposed in Supabase.
- Do not upload this folder to the separate Shamloko Boost project/repository.
- Do not replace or delete other Shamloko files.
