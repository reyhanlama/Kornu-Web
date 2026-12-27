# Kornu web interaction work

For Kornu reading, annotation, notebook, and clipper interaction tasks, use the installed `kornu-conductor` skill at `/Users/rehan/.codex/skills/kornu-conductor/SKILL.md`. Read it and select the relevant specialist skills for the concrete task. Keep ordinary fixes proportional to their scope.

## Working surfaces

- `reading-lab/` contains the current isolated reading and note experiments. Run `npm run reading:preview` and open `http://127.0.0.1:4186/reading-lab/`.
- `clipper-lab/` previews the extension interactions. Run `npm run clipper:preview` and open `http://127.0.0.1:4185/clipper-lab/`.
- `extension/` contains the extension itself. `public/` and `src/` contain web product code. Inspect the relevant files before integration.
- The project uses vanilla browser modules and CSS. Check existing dependencies before adding a framework-specific library.

## Current reading exploration

The user retained the restrained essay layout as a lab option. The current prototype explores selecting words, writing in the margin with autosave, and resuming at the same passage. At narrow widths it uses a bottom sheet. Keep exploration in the requested lab and retain accepted options when comparing new directions.

The lab saves its sample annotations under `kornu.reading-lab.passages.v1` in localStorage. This sample state is independent of profile data. Physical-device keyboard behavior still needs verification.

Use the normal product entry point when checking an integration. Report what was actually tested and any remaining limitations.
