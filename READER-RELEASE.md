# Reader integration

The interface is one sliding surface. The sidebar, the list, and the article page sit side by side; opening a reading slides the same page into full view, and Escape slides it back. `public/studio.js` draws the interface and handles input, `public/studio.css` styles it, and `public/app.js` owns the library, saving, syncing, backups, and capture. They meet at the `host` object in `app.js`.

Sections: **Inbox** holds readings you have not kept, opened, or marked. **Reading now** holds started or kept readings. **Library** holds everything outside Trash. **Notebook** collects every mark and note. Archive and Trash are listed below them. Each view has an address (`#/inbox`, `#/now`, `#/library`, `#/marks`, `#/archive`, `#/trash`, `#/reader/<id>`), and `#/clip?url=…` still receives articles from the clipper.

Click a sentence, or step with the arrow keys, then press 1, 2, or 3 to highlight, 4 to underline, or type to write a note in the margin. Dragging selects any words. Click an empty part of the margin to write about that paragraph, or beside the title to write about the whole reading. Command-Z undoes mark and note changes.

## Saved data

There is no data migration. Paragraph and character offsets are unchanged, and earlier versions of the app can read everything this one writes. Two optional fields are new:

- `color` on a mark: `y`, `r`, `g`, or `b`. A mark without one is a yellow highlight, or blue ink for underlines and notes. A highlight with a note is stored as `kind: "note"` with its highlight colour.
- `keptAt` on a reading: when it was kept from the Inbox.

A mark whose quote no longer matches the saved text is not painted onto other words. It stays in the margin and in the Notebook with its original quote. Empty notes are never stored, and Escape restores the note as it was.

## Inline definitions

Select a single word and choose Define, or click a one-word highlight and choose Define. An anchored bubble shows English meanings, part of speech, pronunciation text, and an example when available. Close, Escape, clicking outside, or scrolling the article dismisses it; closing returns focus to the passage without moving the reader. Lookup creates no annotation.

Free Dictionary API receives only the selected word through an explicit request without cookies or a referrer. Results are cached in memory for the page visit. The bubble credits Wiktionary and the returned license. Empty results, connection failures with retry, cancelled requests, and late responses have distinct handling. The privacy page describes the new request.

## Local preview and rollback

`npm run design:preview` serves a browser-only preview at `http://127.0.0.1:4187`. Its account adapter is outside `public/` and is not included in the deployed site. `PORT` can select another port. Normal development and production keep the existing Supabase configuration.

There is no data migration. Reverting returns the prior interface while retaining existing reading and annotation data. The experimental reading lab remains in its separate checkout.


## Library and recovery release — 5 December 2026

The article-focused web app now includes consistent notebook appearance, full-text article and personal-note search, Active/Archive/Trash collections, Markdown annotations, complete backups, non-destructive restore, and revision-checked profile saves. Existing paragraph and character offsets are preserved. Native iPad storage is unchanged.

### Try locally

Run `npm run design:preview`, then open `http://127.0.0.1:4187`. Search for words inside a sample article, open the matching passage, and use the **…** menu to archive or trash it, and restore it from Trash. In the account menu, export a backup and import it through **Restore backup**; identical versions should be skipped. Edit a note after importing an older backup to see a separate changed version in the preview. Open `http://127.0.0.1:4187/?scenarios=1` to show the optional preview scenarios, which simulate a profile outage and a concurrent edit without accessing real accounts.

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
