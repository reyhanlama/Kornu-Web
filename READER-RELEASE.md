# Reader integration

The article reader uses the Library's navigation frame, header geometry, and neutral appearance. Inter is the shared typeface for headings, reading text, notes, navigation, controls, definitions, settings, and the privacy page. It uses the bundled variable font with a preload; the app no longer requests external fonts. Code blocks retain monospace formatting. The default appearance is dark; Settings contains the persistent appearance switch. The shared sidebar retains Library, Notebook, Inbox, and profile access; actual article headings appear below its navigation. Notes and marks remain on the right, becoming a dismissible modal pane on narrow screens. Focus mode deliberately hides the sidebar and notes.

The existing account storage, snapshot store, cloud payloads, article import, and annotation IDs/offsets remain the source of truth. Empty notes stay drafts until text is entered. A highlight opened for a note stays a highlight in saved data until the note has content. Invalid anchors remain in storage but are not painted onto unrelated text.

Article scrolling is contained within the reading sheet. Character-based positions preserve the visible passage when the notes pane, focus view, or text size changes. Heading and saved-passage jumps offer a Previous position action. Notebook keeps its search and scroll context while opening a reading.

Library navigation is immediate, without staged entrance animations or waiting for images. Returning restores its search, collection, scroll position, and originating reading button. Saved text already cached by profile loading, search, or row hover/focus appears on the first reader render. Uncached text loads inside the same reader frame. Late snapshot responses cannot replace a newer destination; image completion preserves an active note editor.

## Inline definitions

Select a single word and choose Define, or click a one-word highlight and choose Define. An anchored bubble shows English meanings, part of speech, pronunciation text, and an example when available. Close, Escape, clicking outside, or scrolling the article dismisses it; closing returns focus to the passage without moving the reader. Lookup creates no annotation.

Free Dictionary API receives only the selected word through an explicit request without cookies or a referrer. Results are cached in memory for the page visit. The bubble credits Wiktionary and the returned license. Empty results, connection failures with retry, cancelled requests, and late responses have distinct handling. The privacy page describes the new request.

The feature is verified with 34 automated tests and a native Safari lookup against the real provider, including a narrow window. Physical phone selection and software-keyboard behavior remain untested.

## Verification

- `npm run build`: 28 passing tests, including article extraction, clipper behavior, real imported heading/formatting fixtures, existing note identity, empty drafts, highlight conversion, delete/undo, settings, narrow modal behavior, offline queueing, sign-out isolation, and direct links without a local cache.
- Native Safari: imported a real public NN/g article, navigated its actual headings, saved and reopened a passage note after reload, found it in Notebook search, and checked outline and notes behavior in a narrow window.
- Dependency audit repair updated DOMPurify and ws within existing version ranges; audit reported zero vulnerabilities.

The Safari walkthrough used the local preview account adapter. Live Supabase authentication and cross-device synchronization were not exercised with a production account. Physical phone touch selection and software-keyboard behavior still require a device check.

## Local preview and rollback

`npm run design:preview` serves a browser-only preview at `http://127.0.0.1:4187`. Its account adapter is outside `public/` and is not included in the deployed site. `PORT` can select another port. Normal development and production keep the existing Supabase configuration.

There is no data migration. Reverting the reader integration returns the prior workspace UI while retaining existing reading and annotation data. The experimental reading lab remains in its separate checkout.


## Library and recovery release — 5 December 2026

The article-focused web app now includes consistent notebook appearance, full-text article and personal-note search, Active/Archive/Trash collections, Markdown annotations, complete backups, non-destructive restore, and revision-checked profile saves. Existing paragraph and character offsets are preserved. Native iPad storage is unchanged.

### Try locally

Run `npm run design:preview`, then open `http://127.0.0.1:4187`. Search for words inside a sample article, open the matching passage, and use **Reading options** to archive, trash, and restore it. In the account menu, export a backup and import it through **Restore backup**; identical versions should be skipped. Edit a note after importing an older backup to see a separate changed version in the preview. Open `http://127.0.0.1:4187/?scenarios=1` to show the optional preview scenarios, which simulate a profile outage and a concurrent edit without accessing real accounts.

### Existing production database cutover

1. Apply `supabase/migrations/20261205_revision_saves.sql` to the existing Supabase project. It adds revisions, an update trigger, and the authenticated `save_kornu_reading` function. Ownership comes from `auth.uid()`. Applying it does not delete or replace readings. The trigger also increments revisions for legacy writes during the transition.
2. Deploy the new web client. Verify a new reading, a note edit, reload, and a second-browser edit using a dedicated test account. Confirm that the function returns a saved revision and that the interface reaches **Saved to your profile**. The new client never falls back to an unchecked upsert.
3. Apply `supabase/migrations/20261205_revision_cutover.sql`. This removes direct client insert/update/delete permissions on readings and removes the old storage-object update policy. Read access and the authenticated save function remain. New captured files use immutable paths and duplicate uploads do not overwrite existing bytes.
4. Refresh an older tab. A pre-release tab must retain failed writes in its local library/pending queue. The updated client must preserve those pending edits as a recovered reading when their revision is unknown or stale. Never clear browser data as part of this update.
5. Test simultaneous edits in two browsers. The current remote reading and a separate **Recovered version** must both remain available. Test queued changes across a connection interruption and reload, then export and restore the account into a separate test profile.

Until step 3, older clients can still perform unchecked writes. The two-phase sequence allows the new client to be verified before retiring that path. After cutover, rolling back only the web client pauses its profile writes; local content and backups remain available. Prefer a corrected revision-aware client to re-enabling unchecked updates.

### Verification and limits

Release candidate verification: `npm run build` passes all 67 tests and `git diff --check` is clean. Production preflight found that the live Supabase project does not yet expose `save_kornu_reading` (PostgREST `PGRST202`). Apply the first migration before merging this release into the automatically deployed `main` branch.

Automated tests execute the actual migration SQL in a local PostgreSQL runtime, verify account isolation and stale-revision handling, and exercise atomic IndexedDB file staging, metadata storage failure, cancellation, malformed backups, repeat restores, retained books, and annotation preservation. UI tests cover search, Archive/Trash, note exports, account switches, paused saves, and editor continuity.

Native Safari walkthrough: verified dark and light notebook appearance, an unmarked body-text search, source-passage navigation, Archive → Trash → Restore, a version 4 backup with an image and passage note, a complete backup download, and repeat-import duplicate detection. This walkthrough used the local adapter; production Supabase, the live cutover, physical touch selection, and the software keyboard have not been exercised for this release.

Backups protect saved reading copies and files, not inaccessible publisher content or failed images that were never captured. Restore accepts versions 3 and 4. An older incomplete backup is rejected with its missing reference rather than silently dropping content. Trash is retained indefinitely and there is no permanent-delete interface in this release. A web page must already be loaded to use browser-cached content offline; this release does not add a service-worker offline installer.
