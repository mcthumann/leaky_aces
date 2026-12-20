# Leaky Aces on GitHub Pages

The public trainer is served at [mcthumann.github.io/leaky_aces](https://mcthumann.github.io/leaky_aces/). GitHub Actions builds and deploys `main` to Pages. The same build works on a custom domain once the authentication URLs are updated.

## Connect a Supabase project

1. In the Supabase SQL Editor, run [`supabase/migrations/20261129000100_accounts.sql`](../supabase/migrations/20261129000100_accounts.sql) once, or apply it through the Supabase migration CLI. This creates the account tables, account-scoped functions, and row-level security policies. Keep the `public` schema exposed to the Data API.
2. In **Authentication → URL Configuration**, set **Site URL** to `https://mcthumann.github.io/leaky_aces/`. Add `https://mcthumann.github.io/leaky_aces/?room=profile` to **Redirect URLs**. Update both values if the website moves to a different host or path.
3. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables**. Set `RANGELAB_SUPABASE_URL` to the project’s HTTPS URL and `RANGELAB_SUPABASE_PUBLISHABLE_KEY` to its `sb_publishable_…` key. The Pages build accepts this browser-safe key format. Keep privileged keys and SMTP credentials in their respective dashboards.
4. Set `RANGELAB_ACCOUNTS_ENABLED` to `true` when Supabase is ready. In GitHub, run **Actions → Publish Leaky Aces → Run workflow** if no deployment is queued. Verify **Profile → Sign in** and check that preferences persist across sign-ins.

Email sign-in sends a link that should be opened in the requesting browser. Supabase’s built-in SMTP sends only to project team addresses. To open email sign-in to players, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) in Supabase. For [Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), configure the provider in Supabase with your Google OAuth client, then set the GitHub repository variable `RANGELAB_GOOGLE_SIGN_IN` to `true`. Set `RANGELAB_EMAIL_SIGN_IN` to `false` if you want to launch with only Google sign-in.

## Local build and storage

Run `node scripts/build.mjs --pages`, then `node scripts/serve.mjs --dist`. With no project variables the Pages site runs in guest mode. For a local sign-in test, supply the same build variables and add `http://127.0.0.1:4173/?room=profile` to the Supabase redirect allowlist. The Pages build installs an integrity-checked copy of Supabase’s browser SDK when accounts are configured. It stays on the same origin as the website.

The browser parses and stores hand histories on this device. The account database syncs setup preferences. A new website address has its own browser storage, so imports from an old hosting link can be brought over by uploading the original files again.

## Confirm a release

Each Pages build stamps the Git commit into the page and its service worker. The build label at the bottom of Settings identifies the code loaded in that tab. An existing tab can continue running an earlier release after GitHub has published a new one. Once the new assets are ready, Leaky Aces shows **Leaky Aces update ready** and a **Reload** button. An older tab from before the notice was added can pick up the change on a normal reload. Imports stay in the browser across a reload.

## Search and public poker puzzles

The web build generates the puzzle library, individual lessons and sitemap from [the lesson list](../scripts/study/content.mjs). Keep published slugs stable. Share the clean puzzle URL so a player can try the decision before reading the answer. Personal hands, scores and challenge codes are excluded from the sitemap.

1. Add the **URL prefix** property `https://mcthumann.github.io/leaky_aces/` in [Google Search Console](https://search.google.com/search-console/). Use **HTML tag** for ownership verification.
2. Save the public tag or its content value in [Actions → Variables](https://github.com/mcthumann/leaky_aces/settings/variables/actions) as `GOOGLE_SITE_VERIFICATION`. Start a new [Publish Leaky Aces](https://github.com/mcthumann/leaky_aces/actions/workflows/pages.yml) run on main. After deployment, click **Verify** and leave the variable in place.
3. Submit [sitemap.xml](https://mcthumann.github.io/leaky_aces/sitemap.xml) under **Sitemaps**. Use **URL inspection** to request indexing of the homepage and the puzzle library. Check coverage and search queries after Google crawls the pages. Only the host root can serve a robots.txt file for GitHub Pages.

Before switching to a purchased domain, verify it in GitHub Pages, update the public APP_URL in src/share.js and the image URLs in index.html, and update the sign-in configuration above. Set up DNS and HTTPS, test old challenge links and verify the new property in Search Console. Players will need their original hand exports on the new origin.
