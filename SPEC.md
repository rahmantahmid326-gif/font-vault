# Font Vault: Build Instructions

> **How to use this file:** save it in your repo as `.github/copilot-instructions.md` (Copilot reads it automatically) and also keep a copy as `SPEC.md`. Then give Copilot **one milestone at a time** using the prompt at the bottom.

## 0. Working rules (read first)

You are the junior developer. The senior dev wrote this spec. Follow it exactly.

1. Work on **one milestone at a time**. Do not start the next until the current one's acceptance criteria pass.
2. If something is unclear, **ask**. Do not guess or invent features.
3. Use **TypeScript strict mode**. No `any`. Small files, small functions.
4. Write **unit tests (Vitest)** for every pure function (parser, dedupe, filters, script/installer logic).
5. After each milestone: run lint + tests, then commit with a clear message.
6. **Never modify or delete files inside the user's font library.** The library is read-only. Installing means _copying_.
7. **Never delete anything the app did not install itself.** System fonts are read-only.
8. Show a confirmation dialog before any install or uninstall.

## 1. Goal

A macOS (Apple Silicon M1) desktop app that lets a designer point at a huge, deeply nested folder of downloaded fonts (about 5GB, thousands of files, e.g. `font/july/serif/playfair/playfair.ttf`) and then:

- browse every font and style with live previews, **without installing anything**
- filter and search by category, language, weight, license and more
- install or uninstall selected fonts (permanent or temporary)
- see the fonts already installed on the Mac
- organise fonts into collections and favourites

The user works in Photoshop, Illustrator, Figma, Word and Canva, and needs **English, Bangla and Arabic** support.

## 2. Stack (do not change without asking)

- **Electron + electron-vite**, React 18, TypeScript, **Tailwind CSS**
- **SQLite** via `better-sqlite3` (the index lives in the app's userData folder)
- **fontkit** to parse fonts (supports TTF/OTF/TTC/WOFF/WOFF2, variable fonts, `name`, `OS/2`, `cmap`, `fvar`)
- `@tanstack/react-virtual` for the virtualised grid, `zustand` for UI state, `vitest` for tests
- `electron-builder` for the macOS arm64 `.dmg`
- Security: `contextIsolation: true`, `nodeIntegration: false`, typed IPC through a preload script. The renderer never touches the filesystem directly.

## 3. Folder structure

```
src/main/        scanner/, parser/, db/, installer/, ai/, ipc.ts
src/preload/     index.ts
src/renderer/    components/, pages/, store/
src/shared/      types.ts, constants.ts
tests/
```

## 4. Business rules (most important section)

### 4.1 Scanning

- User picks a **root folder**. Walk it **recursively, any depth**.
- Collect `.ttf .otf .ttc .woff .woff2`. Ignore everything else, plus hidden files and `__MACOSX`.
- Parse in **worker threads**, a few at a time, and send progress events to the UI.
- **Incremental rescan:** skip files whose `path + size + mtime` are unchanged. Remove DB rows for files that no longer exist.
- A corrupt file must not crash the scan. Mark it `broken` and continue.

### 4.2 Duplicates and format preference

- **Group key** = lowercase PostScript name (name ID 6). If missing, use normalised `family|style`.
- Within a group, choose the **preferred file** by format: **TTF > OTF > TTC**. Tie-break: more glyphs, then shorter path.
- **WOFF/WOFF2 are never installable.** Status `unsupported`; hidden by default. If a font exists _only_ as WOFF/WOFF2, show it in a "Web-only fonts" filter, greyed out, with the install button disabled.
- A font that has no TTF but has an OTF must still appear and be installable (use the OTF).
- Non-preferred copies get status `duplicate`. They are hidden by default, but a font's detail drawer lists **every copy with its folder path** and lets the user switch the preferred one.
- A header toggle: "Show duplicates / other formats".

### 4.3 Metadata to extract per font

family, subfamily (style), typographic family and subfamily (name IDs 16 and 17, preferred), full name, PostScript name, weight (OS/2 `usWeightClass`), width, italic flag, variable flag and axes, glyph count, designer (name ID 9), foundry (ID 8), license text and URL (IDs 13 and 14), and **embedding permission** (OS/2 `fsType`).

### 4.4 Language support (from `cmap`)

Compute coverage and store booleans:

- **Latin:** basic Latin letters and digits present
- **Bangla:** ≥ 90% of U+0980–U+09FF assigned characters, including U+09CD (hasanta)
- **Arabic:** ≥ 90% of the core Arabic letters U+0621–U+064A plus U+0660–U+0669
  Store the coverage percent too. The filter UI exposes: English, Bangla, Arabic.

### 4.5 Installing on macOS

- **Install** = copy the preferred file to `~/Library/Fonts/` (per-user, no admin needed).
- On a filename collision with a different file, add a numeric suffix. If it is the identical file, skip it.
- **Temporary install** = same copy, flagged `temporary`. Remove all temporary fonts when the user presses "Clean up temporary" or when the app quits (ask first).
- Record every install in the `installs` table (source font id, installed path, time, temporary flag).
- **Uninstall** is allowed **only** for rows in `installs`.
- After installing, show a notice: _"Adobe apps and Figma may need a restart to see new fonts."_
- Canva does not read installed fonts. Add a **"Reveal in Finder"** button so the user can upload the file to Canva.

### 4.6 Installed fonts view

Scan `~/Library/Fonts`, `/Library/Fonts` and `/System/Library/Fonts` (read-only). Mark each font as _System_, _User_, or _Installed by Font Vault_. In the library, show an "installed" badge on any font whose PostScript name is already installed, with a "hide installed" filter.

## 5. Data model (SQLite)

- `fonts`: id, path, root_id, ext, size, mtime, group_key, postscript_name, family, style, typo_family, typo_style, full_name, weight, width, italic, is_variable, axes_json, glyph_count, designer, foundry, license_text, license_url, embed_flag, has_latin, has_bangla, has_arabic, status (`active|duplicate|unsupported|broken`), is_preferred
- `family_tags`: family_key, tag, source (`folder|meta|ai|user`), confirmed (bool)
- `collections`, `collection_items` (supports favourites as a built-in collection)
- `installs`: font_id, installed_path, installed_at, temporary
- `ai_cache`: family_key, model, result_json, created_at
- `roots`: id, path, last_scan_at

## 5.1 Tags (fixed vocabulary, do not invent new ones)

`serif, sans-serif, slab-serif, script, script-serif, handwritten, calligraphic, display, retro, vintage, blackletter, monospace, decorative, geometric, humanist, grotesque, elegant, bold-headline, body-text, kufi, naskh, thuluth, nastaliq`
Tags attach to a **family**, not to a single file. Users can also create their own custom tags (source `user`).

## 6. Screens

1. **Library:** left sidebar filters, top search and sample-text box, virtualised grid of family cards. Each card shows every style as a row with a live preview. A checkbox on each style, plus "select whole family".
2. **Font detail drawer:** all styles, all copies and folder paths, metadata, license and embedding warning, glyph viewer (grid of characters, click to copy), variable-axes sliders.
3. **Installed:** installed fonts with their source (System, User, Font Vault).
4. **Collections:** create, rename, add and remove fonts, one-click install of a whole collection.
5. **Compare:** 2 to 4 fonts side by side with shared custom text and size slider.
6. **Review tags:** AI-suggested tags shown with a dotted outline; Accept, Reject, or Accept all for a family.
7. **Settings:** manage roots, AI provider, cleanup.

**Filters:** category tags, language (EN, BN, AR), weight range, width, italic, variable only, license (commercial OK, restricted, unknown), installed or not, collection, folder path.

Live previews of **uninstalled** fonts: register a custom protocol (e.g. `fontvault://font/<id>`) that streams the file, then load it with the `FontFace` API. Load only fonts that are visible (virtualised list), and unload when scrolled away.

## 7. AI tagging (free options)

- The app renders a sample image per **family** (use the Regular style; text such as "Hamburgefonstiv Rag 0123" for Latin, plus a Bangla or Arabic line if supported).
- Send the image to a **vision model** and ask for tags **chosen only from the vocabulary in 5.1**, as JSON.
- Providers (selectable in Settings, behind one `AiProvider` interface):
  1. **Ollama (local, free, private):** `http://localhost:11434`, user picks any installed vision model.
  2. **Gemini free API tier:** user pastes their own API key; respect rate limits with a queue and backoff. Limits change, so do not hard-code them.
- **Cache everything** in `ai_cache`; never ask twice for the same family and model.
- Run as a **resumable background job** with a progress bar. Results arrive as unconfirmed suggestions.
- Before AI: auto-tag from **folder names** (source `folder`, e.g. a path segment `serif` or `script`) and from **metadata** (`OS/2` sFamilyClass, PANOSE, monospace flag). Show these as suggestions too.

## 8. Milestones (acceptance criteria)

**M0 Scaffold.** electron-vite + React + TS + Tailwind, ESLint, Prettier, Vitest, secure preload. _Done when:_ `npm run dev` opens an empty window and `npm test` passes.

**M1 Scanner and index.** Walk, parse, store in SQLite, workers, progress events, incremental rescan. _Done when:_ a test folder with nested dirs, mixed formats and one corrupt file is indexed correctly and a second scan is near-instant.

**M2 Dedupe.** Implement 4.2 exactly. _Done when:_ unit tests cover: TTF+OTF+WOFF of one font, OTF-only, WOFF-only, same font in two folders.

**M3 Library UI.** Virtualised grid, live previews, sample-text box, selection. _Done when:_ scrolling 5,000+ families stays smooth and memory stays flat.

**M4 Search and filters.** Everything in section 6. _Done when:_ filters combine (AND) and results update instantly from SQLite queries.

**M5 Install and Installed view.** Rules 4.5 and 4.6, with confirmations. _Done when:_ install, temporary install, cleanup and uninstall all work, and the app refuses to delete a font it did not install.

**M6 Detail drawer, glyph viewer, compare, collections, favourites.**

**M7 Tagging.** Folder and metadata tags first, then Ollama, then Gemini. Review screen.

**M8 Package.** Signed-optional arm64 `.dmg` via electron-builder. A README with setup steps.

## 9. Do not

- Do not upload fonts or font files anywhere. Only the small sample image goes to an AI provider, and only if the user enabled one.
- Do not add Supabase, accounts or any cloud service. This is a local app.
- Do not parse fonts in the renderer process.
- Do not scan or hash the whole 5GB eagerly. Be lazy and incremental.

## 10. Prompt to paste into Copilot for each milestone

```
Read SPEC.md fully. We are doing milestone M<N> only.
First, restate the acceptance criteria and list the files you will create or change.
Wait for my OK, then implement it with tests, and tell me how to verify it.
Do not touch anything outside this milestone.
```
