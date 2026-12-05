# Kornu Web

A browser based Kornu prototype that uses the existing visual identity and the same sample readings as Kornu for iPad. It is a separate web client; it does not yet sync with the installed iPad app.

## Run locally

```sh
npm start
```

Open `http://127.0.0.1:4173` in a browser. Node 20 or newer is required. Set `PORT` to use another port. The server binds to localhost by default. To test without running a hosted service, clone this repository and run the command above from its root.

## Clip articles from Chrome

The first browser extension lives in [`extension/`](extension/), inside this repository. It does not need a separate project, but saving requires a Kornu account. In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select this repository's `extension` folder. Pin **Kornu Clipper** if you want it visible in the toolbar.

Open a public article, click the Kornu icon, and choose **Save reading**. Access to the production Kornu site and local preview is included in the extension; a different site address may require Chrome's permission on the first save so the popup can read capture status. Normally, Kornu captures in a background tab while the popup shows the saving stage. If you are signed out, the popup asks you to continue in Kornu, where sign-in resumes the pending clip. When capture finishes, the background tab closes and the popup offers **Open reading**. Browsers that require extension-created tabs to be active open Kornu directly instead; capture continues in the reading tab. If the article needs review, Kornu says so. A link already in that library returns its existing reading. The extension clips the page URL; it does not copy the page's DOM or bypass sites that block Kornu's importer.

The extension's **Kornu site** field defaults to `https://kornu.netlify.app/`. Change it to `http://127.0.0.1:4173/` to test the local server with Supabase environment variables configured. The choice is stored in the extension on this browser. If you are signed out, the clipper opens Kornu's sign-in screen and keeps the article pending. Capture starts after you sign in; it will not save a guest copy.

After changing extension files locally, use **Reload** on the Kornu Clipper card in `chrome://extensions` before testing the updated popup. Chrome caches the manifest until this step; refreshing the article or Kornu tab does not update extension permissions. If Chrome reports “Only permissions specified in the manifest may be requested,” reload the extension and reopen its popup.

### Preview the clipper design

Run `npm run clipper:preview` and open `http://127.0.0.1:4185/clipper-lab/`. This local design canvas loads the extension's real popup HTML, CSS, and JavaScript with simulated browser APIs. Choose a scenario, play the full capture, or hold the Text, Images, and Outcome states for visual review. Article context and the event log are in the collapsed controls below the popup. The preview does not import an article or change a real Kornu library. The preview files live outside `extension/`, so they are not part of the unpacked extension.

## Deploy on Netlify

Connect this repository to a Netlify site and deploy the `main` branch. The checked-in `netlify.toml` sets the publish directory to `public`, runs the project checks and account client build, and bundles the article capture function. Keep the base directory at the repository root. Netlify installs the npm dependencies and uses Node 24 from `.nvmrc`.

Deploy from the Git repository so Netlify builds the `netlify/functions` code. Uploading only the `public` folder makes the interface available but cannot provide article import. The app uses hash routes (`/#/library`, `/#/reader/...`), so it does not need a catch-all page rewrite. If a linked site still shows Netlify's 404 page, inspect the latest deploy's file explorer and confirm that `public/index.html` was published.

## Activate Google sign-in and private profiles

The production Netlify site is connected to Kornu's Supabase project and Google provider. Google OAuth is currently in **Testing** mode, so only accounts added as test users in Google Auth Platform → Audience can sign in. To set up another deployment:

1. Create a Supabase project. In its SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). This creates a private `kornu_readings` table and private `kornu-assets` bucket with per-user access rules.
2. In Google Cloud, create an OAuth **Web application** client. Add the production Kornu origin (and each local origin used for testing) under **Authorized JavaScript origins**. Set its **Authorized redirect URI** to the Supabase callback URL shown under Supabase **Authentication → Providers → Google** (usually `https://PROJECT_REF.supabase.co/auth/v1/callback`). Add its client ID and client secret to that Supabase Google provider and enable it. Keep the Google client secret in Supabase; it does not belong in this repository or Netlify's public build variables.
3. In Supabase **Authentication → URL Configuration**, set **Site URL** to the production Netlify origin. Add that exact URL, `http://127.0.0.1:4173/`, and `http://127.0.0.1:4174/` to **Redirect URLs** as needed for the environments you actually use. Add any custom domain or preview origin you use. Kornu's OAuth request redirects back to the origin and root path, so each allowed URL must match that destination.
4. In Netlify's environment variables, set `KORNU_SUPABASE_URL` to the project's HTTPS URL and `KORNU_SUPABASE_PUBLISHABLE_KEY` to its **publishable** key, then redeploy. For local development, set the same two environment variables before `npm start`. Both values are intentionally included in the browser build; **never use the service-role key** there.

Sign-in is required to enter Kornu. Existing browser-only libraries from earlier builds remain local until the user chooses **Copy this browser's library into my profile** from the account menu. Profile readings, rich article snapshots, marks, notes, and progress are stored in the table; saved article images and imported book files are stored in the private bucket. The browser retains a local cache and queues changes if a cloud save fails. The account menu reports the save state. Account data is protected by Supabase row level security, not by hiding the publishable key.

The installed iPad app still uses its own local store. This setup prepares web accounts; it does not yet connect the native app.

## Working now

- Library, Inbox, Marks & Notes, and responsive article Reader.
- The current web interface focuses on articles. Ebook import and reading are paused; previously saved book files and covers are retained and included in complete backups.
- Paste a public article link. Mozilla Readability prepares a structured reading copy with headings, emphasis, links, lists, quotations, tables, image placement, and author information when available.
- For a Medium story blocked by its browser challenge, Kornu tries the publication or author's public RSS feed. It accepts a matching long entry and labels the reading as an RSS capture.
- Kornu downloads supported article images through its local capture server and stores them with the reading in browser IndexedDB. A failed image appears as a placeholder with an explicit warning.
- Recapture an older article from the Reader. If it has marks or a reading note, Kornu creates a new copy so those annotations stay attached to the original version.
- Select words within one paragraph to highlight, underline, or attach a typed passage note. Notes appear with a wavy underline and a numbered margin marker.
- Marks & Notes and the Reader rail jump to the relevant paragraph.
- Reading-level notes, article-body and annotation search, reading-status filters, and reading progress. Search uses saved text and shows a relevant passage; it never changes annotation offsets.
- Active, Archive, and recoverable Trash collections. Trash has no automatic expiry or permanent-delete action in this release. Archived passages remain in Notebook; trashed passages are hidden until restored.
- Copy a quotation and thought, export a reading’s annotations to Markdown, or export the currently filtered Notebook results with source links.
- Complete version 4 JSON backups and previewed restoration of version 3/4 backups. Exports include every saved snapshot, referenced saved image, and retained book file; missing files stop the export with a specific error. Source URLs and legacy external-image links remain links rather than website archives.
- Backup restore adds missing readings, skips identical or previously restored versions, and keeps changed versions as separate copies. Existing work is never overwritten. Restore stages files in one IndexedDB transaction and commits library metadata only after validation and staging succeed. Backups are limited to 250 MB; individual files to 50 MB.
- Revision-checked profile saves with automatic retry on reconnection and return to the tab. Conflicting edits are preserved as separate recovered readings. The account menu and passage editor distinguish device saves, syncing, profile saves, and device storage failure.
- Browser local storage holds library metadata and marks; IndexedDB holds rich article snapshots, image files, and original book files on this browser profile. When cloud storage is configured and the user signs in, these can also be saved to a private profile.

## Current limits

The web and iPad apps have separate stores and IDs. Pencil ink, handwritten notes, fixed pages, and annotated PDF export remain native app work. Previously saved ebooks are retained for backup compatibility but are hidden from the current article interface. DRM-protected books cannot be opened. Some unusually formatted books may lose publisher styling because Kornu sanitizes their chapters. Browser storage is subject to each browser's quota and can be cleared by the browser or user; profile storage requires the Supabase setup above. Older web imports remain in their original plain-text format until recaptured. The article importer is a reader-copy extractor, not a pixel-perfect website archiver: embedded media, interactive layouts, paywalled pages, JavaScript-rendered pages, and sites that block automated requests may fail. Medium's public RSS feeds contain only recent stories, and paywalled stories are not available there in full; if a blocked story has no suitable feed entry, Kornu keeps its original link for review. It captures up to 30 supported images of at most 4 MB each. The hosted capture function checks the destination at connection time and has a per-client request limit. Review function usage and errors in Netlify after deployment. The local Node server still listens only on `127.0.0.1`.

The article extraction layer uses [Mozilla Readability](https://github.com/mozilla/readability). Captured inline HTML is rebuilt from a small allowlist before it reaches the Reader.

Book parsing uses [foliate-js](https://github.com/johnfactotum/foliate-js). Chapters are displayed with a [DOMPurify](https://github.com/cure53/DOMPurify) allowlist and Kornu's reading typography.

The original sample reading text is bundled for review, and its editorial image was generated for the Kornu prototype.

## Revision-safe storage release

The updated client requires the revision-save database function; it deliberately does not fall back to unrestricted upserts. Fresh deployments can run the updated `supabase/schema.sql`. Existing deployments must use the ordered migration and verification steps in [READER-RELEASE.md](READER-RELEASE.md). Installing only the web files leaves profile saves queued on-device until the database migration is installed.

Open the preview with `?scenarios=1` to show two development-only controls under **Preview scenarios**: simulate a profile connection interruption and simulate another-device edit on the next save. The adapter uses local storage and never connects to a production account. These controls and adapter files are outside the published `public/` directory.

The test suite includes a local PostgreSQL runtime for migration behavior and IndexedDB transaction tests. These are development dependencies and are not bundled into the browser app. Hosted Supabase and physical-device verification remain separate from these automated checks.
