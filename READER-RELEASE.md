# Reader integration

The article reader now uses the retained reading-lab direction in the main app. The default appearance is neutral dark; Settings contains the persistent appearance switch. The left panel contains only headings imported from the current article. Notebook, Library, and secondary actions live in the header. Notes and marks remain on the right, becoming a dismissible modal pane on narrow screens.

The existing account storage, snapshot store, cloud payloads, article import, and annotation IDs/offsets remain the source of truth. Empty notes stay drafts until text is entered. A highlight opened for a note stays a highlight in saved data until the note has content. Invalid anchors remain in storage but are not painted onto unrelated text.

Article scrolling is contained within the reading sheet. Character-based positions preserve the visible passage when the notes pane, focus view, or text size changes. Heading and saved-passage jumps offer a Previous position action. Notebook keeps its search and scroll context while opening a reading.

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
