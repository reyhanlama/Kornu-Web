# Desk reader experiment

Open `http://127.0.0.1:4186/reading-lab/?v=5` after running `npm run reading:preview` in this checkout. For an unframed view, open `/reading-lab/frame.html?design=desk`.

This retained option follows the structure and UI treatment of the [Searchable reference](https://mobbin.com/screens/00504e44-ea75-42ef-b490-206c172b3897): compact top navigation, a left rail, a central document, and a persistent right panel. The report-building palette and AI chat are replaced by Kornu article sections and passage notes. Following the user's correction, this study departs from Press: sans-serif document type, compact headings, rounded controls, soft note surfaces, and restrained shadows. Inter is a visual approximation; the exact font in the screenshot has not been independently identified. The bundled Inter font comes from the official rsms.me distribution, with its license beside it.

The previous Paper, Focus, Previous, and Workspace options are retained. Desk uses the existing lab annotation format and local sample state (`kornu.reading-lab.passages.v1`); it never accesses profile data or the published app.

Try:

- Select words to highlight, underline, or write a passage note.
- Use the note button beside any paragraph to annotate the whole paragraph.
- Filter All, Notes, or Highlights in the right pane, edit a note, and use Done or Escape to return to its passage.
- Jump between article sections, change text size, or use Focus to temporarily hide the side panes.
- On narrow screens, use Notes in the top bar; the writer uses the retained bottom-sheet layout.

`desk.js` supplies only the new study's navigation and note-pane markup. `desk.css` scopes its presentation to `body[data-study=desk]`. Shared selection, anchoring, autosave, notebook, deletion, undo, and local storage continue through `frame.js`. The shell exposes Desk as option 5.

## Soft desk

Option 6 (`?v=6` in the studio, or `frame.html?design=softdesk`) keeps the floating document and right-side notes arrangement inspired by the user's Microsoft Loop reference. It now uses Kornu's logo green (`#264A3B`) and sage tints in light mode, with neutral charcoal surfaces and restrained green indicators in dark mode. The article defaults to 17px, note text to 14px, and the editor to 16px. The earlier Desk and other lab options remain available.

The document and notes list scroll independently inside a stable viewport. Reflowing the reading column preserves a visible text anchor. Reading/Notebook navigation remembers each view's position. The side outline tracks the current paragraph.

The interaction review led to these changes:

| Before | After | Why |
| --- | --- | --- |
| “Choose a passage” only showed instructions | Add note opens a note on the visible paragraph; word selection still creates a precise passage note | The action now starts the task it promises |
| Nested note cards, quote boxes and equal-weight controls | Simple note rows, underlined filters and a shared control scale | Reading and note content have priority |
| Weak note/passage correspondence | One active mark appears in the passage and its note row | The current context remains clear |
| Mobile overlays left the background interactive | Backdrop, inert background, dialog semantics and keyboard focus wrapping | Notes and editing have a clear interaction boundary |
| Escape could close a popup and the notes pane together | Escape dismisses the topmost layer only | One action performs one reversal |
| Header counts could lag behind autosave | Counts update without rebuilding the focused textarea | Saving feedback stays consistent |
| An overlap could retain a deleted empty-draft ID | Choices resolve only surviving marks; long choices are bounded to the viewport | Empty drafts and long quotations remain safe |

Both themes share component geometry in `soft-desk.css`; `soft-desk-dark.css` changes semantic palette tokens only. Dark mode is the default. Change it under **Settings → Appearance → Dark mode**, or use `frame.html?design=softdesk&theme=dark`. The choice persists under `kornu.reading-lab.softdesk.theme.v1`, independently of annotations. A saved light-mode choice is respected, and explicit theme URLs override the saved preference. Opening Settings and changing the theme preserve the open note editor; Escape closes Settings before any underlying editor or notes pane.

Annotations remain in `kornu.reading-lab.passages.v1`, independent of profile data. The browser checks cover both themes, desktop and narrow layouts, selection/overlap handling, note creation/autosave/cleanup, synchronized counts, keyboard dismissal/focus wrapping, scrolling and view-position restoration. Physical-device touch selection and on-screen keyboard behavior still need device verification.

## Product research: contextual reading navigation (5 December 2026)

**Job:** Read an article, consult its outline or an annotation, then resume the same passage. The user's screenshot identifies the persistent “Your space” block as questionable and explicitly retains “In this reading.” The product designer/researcher reviewed the source and external evidence; no participant sessions were conducted.

### Evidence and limits

- [Li et al., CHI 2019: Reader View study](https://www.microsoft.com/en-us/research/wp-content/uploads/2019/01/readerview_chi2019.pdf): a 391-participant study found faster reading and better perceived readability for simplified Reader View pages. It did not isolate individual layout changes, and the result does not establish a benefit for Kornu or this sidebar change.
- [NN/G: hidden navigation research](https://www.nngroup.com/articles/hamburger-menus/): hidden navigation was discovered and used less readily in the sites studied. This argues for retaining a visible, labelled Notebook destination, rather than concealing it in an unexplained icon or adding a Workspace menu with no additional useful destinations.
- [NN/G: table-of-contents guidance](https://www.nngroup.com/articles/table-of-contents/): section links should match their destination headings. The sample now uses one source for outline labels and visible section headings. Paragraph text and stored character offsets are unchanged. Real imports should derive the outline from genuine document headings.
- [Readwise: previous-location return](https://docs.readwise.io/reader/docs/faqs#how-do-i-return-to-my-previous-location-after-skimming-ahead-or-backward): an official product example of a one-action return after a detour. Kornu's prototype remembers the position before an intentional section/note jump; it does not infer reading progress, completed content, or comprehension from scrolling.
- [W3C: Visual Presentation (AAA)](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation): explains why adjustable presentation, bounded line length, left alignment and generous spacing matter. This is a design guardrail, not a claim of WCAG conformance for this prototype.

### Hypotheses and proposed validation

These are hypotheses and proposed exploratory criteria, not measured product outcomes. A five-person study is for finding usability problems, not establishing statistical significance.

| Hypothesis | Implemented decision | Proposed test and falsification |
| --- | --- | --- |
| H1: Removing redundant global navigation reduces distraction without making notes harder to find | Outline-only rail; labelled Notebook header action on desktop/mobile; search inside Notebook; explicit Back to reading | Compare baseline/revised task sessions. At least 4 of 5 exploratory participants should find Notebook and search unaided within 10 seconds. Reject/revise if task completion gets slower or destinations are missed despite a better distraction rating. |
| H2: A truthful contextual outline improves orientation | Visible headings match the retained outline; active section follows reading; mobile/tablet contents dialog; jumps focus a visible heading | Ask participants to identify their current section and reach a named section. Target at least 4 of 5 unaided. Technical checks require visible keyboard destinations, a correctly active final section, and no hidden-label controls. |
| H3: Reversible detours reduce the effort of recovering one's place | Previous position restores the visible text anchor after a section/note jump, including after editor/pane reflow | Ask readers to consult a different section/note and resume. Returning should take one action without searching. Reject if the paragraph or line of sight changes unexpectedly. This is the latest jump's previous position, not a history stack or permanent bookmark. |
| H4: Removing navigation must not widen the text into an uncomfortable reading measure | Bounded article column; existing text-size controls and line spacing; notes retain their accepted desktop default | Check notes open/closed, Focus, larger text, and narrow viewports. Test browser zoom separately with readers. Reject layouts with horizontal reading scroll, clipped actions, or uncontrolled line length. |

The previous lab variants, right-side annotation arrangement, dark default, Settings appearance switch, larger sans-serif type, saved annotations, and independent article/notes scrolling are retained. The persistent global block is removed only from Soft desk. The contents rail becomes an on-demand labelled control when there is insufficient width for it.

### Verification for this pass

Browser checks passed at 1440px, 900px, 390px and 320px widths, including light/dark palettes, visible Notebook/search access, the mobile contents dialog, heading focus and final-section tracking. Intentional section and note jumps returned to the same pre-jump scroll position and paragraph offset. Reading/Notebook navigation preserved position. The article remained bounded at wide widths and reflowed without horizontal scrolling at narrow widths. Existing saved note content and the seven stored sample annotations remained intact. No browser errors were observed. Both changed JavaScript modules passed syntax checks and all four existing annotation-storage tests passed.

These checks verify implementation behavior only. Distraction, comprehension, discoverability/task-time targets, browser zoom with readers, and physical-device touch/keyboard use have not been validated in participant sessions. H1–H4 therefore remain product hypotheses pending the proposed study.
