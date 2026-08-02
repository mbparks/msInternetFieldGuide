# INTERNET FIELD GUIDE v1.0.0

**Observe the web in the wild.**

INTERNET FIELD GUIDE is a local-first Tampermonkey instrument for observing, annotating, connecting, revisiting, and preserving unusual parts of the internet. It combines a field notebook, specimen cabinet, page-inspection lens, research trail, and personal web archive without reducing a page or site to a single quality, ethics, accessibility, or privacy score.

The central rule is simple:

> Record what you observed separately from what you think it means.

## Install

1. Install Tampermonkey in a supported desktop browser.
2. Open `internet-field-guide.user.js`.
3. Confirm installation.
4. Visit any HTTP or HTTPS page.
5. Open the vertical **FIELD GUIDE** tab.

Keyboard shortcuts:

- `Alt+Shift+G` — open or close the guide
- `Alt+Shift+L` — toggle Habitat Lens
- `Alt+Shift+P` — open the command palette
- `Escape` — cancel element selection, repair mode, or modal tools

## The basic workflow

**Mark → Describe → Preserve → Revisit**

Use **Easy mode** for a compact capture path:

1. Capture the page, selected text, or an interface element.
2. Give the specimen a title.
3. Record the observation.
4. Add an interpretation only when useful.
5. Choose a field mark and specimen type.
6. Save.

Use **Advanced mode** for classification, expeditions, relationships, page surveys, evidence capture, durable-anchor repair, collection review, storage diagnostics, and preservation exports.

## Core capabilities

### Field observations

- Page-level field notes
- Persistent text highlights
- Element annotations
- Observation and interpretation separation
- Confidence, rarity, habitat, condition, behavior, tags, and custom taxonomy
- Naturalist-style field marks
- Revisit dates and overdue queues

### Expeditions and trails

- Named investigations built around a research question
- Active, paused, complete, and reopened expeditions
- Automatic collection into the active expedition
- Discovery trails and referrer context
- Manual specimen relationships and backlinks
- Markdown and self-contained HTML expedition reports

### Habitat Lens

- Controls and interactive regions
- Fixed and sticky overlays
- Accessibility signals
- External resources and embeds
- Hidden content
- Broken or placeholder resources
- Clickable inspection overlays
- Descriptive page surveys
- Direct capture of findings as specimens

Habitat Lens reports observable properties. It does not claim to know a site owner’s intent.

### Durable annotations

- Multiple selector strategies
- Text quote, prefix, and suffix anchors
- Semantic element anchors
- Fuzzy text restoration
- Restoration confidence
- Orphan detection
- Manual text and element reattachment
- Dynamic-page retry behavior

### Evidence and preservation

- User-attached PNG, JPEG, and WebP evidence
- Best-effort viewport and element renderings
- Sanitized HTML fragments
- Readable-text captures
- Page metadata snapshots
- Linked-resource manifests
- SHA-256 evidence hashes
- External archive references
- Evidence packages and evidence index exports

### Collection and reliability

- Searchable and paginated specimen cabinet
- Batch tagging, expedition assignment, revisit scheduling, archiving, and deletion
- Custom taxonomy manager
- Domain, tag, type, and habitat summaries
- Review queues for orphaned marks, classification gaps, page changes, and revisits
- Likely-duplicate review groups
- Global Tampermonkey storage with automatic chunking
- Optional IndexedDB cache
- Restore points
- Archive validation and normalization
- Undoable deletion

## Stable v1.0 archive format

v1.0 introduces schema 10 and archive format version 1.

Each archive now carries:

- A persistent archive ID
- Creation and update timestamps
- Schema and format versions
- Import history
- A release manifest with record and evidence counts
- A SHA-256 archive hash in stable JSON exports

Archives from v0.1 through v0.9 migrate automatically. The established Tampermonkey storage keys remain unchanged.

See `ARCHIVE_FORMAT.md` for the format contract.

## Export formats

### Stable JSON archive

The complete editable archive, including evidence payloads, fingerprints, surveys, expeditions, trails, taxonomy, and integrity metadata. This is the preferred backup and migration format.

### Portable archive viewer

A single self-contained HTML file containing the complete archive and a read-only viewer. It supports search and filtering by specimen type, expedition, and domain. The viewer can extract its embedded JSON without requiring INTERNET FIELD GUIDE or Tampermonkey.

### CSV specimen index

A flat index for spreadsheets, data analysis, and catalog workflows. Evidence payloads and page checkpoints are intentionally omitted.

### Markdown notebook

A readable chronological field notebook containing observations, interpretations, classification, relationships, and evidence indexes.

### Publication HTML

A searchable, presentation-oriented static field guide. Use it for curated private sharing or publication only after reviewing captured content and rights.

### Evidence index and specimen evidence packages

Evidence-focused exports with hashes, source metadata, capture methods, and optional payloads.

## Privacy and network behavior

- No telemetry
- No analytics
- No account
- No automatic cloud sync
- No hidden network requests
- No automatic Internet Archive upload
- No advertising or affiliate behavior

Internet Archive lookup and source-page opening occur only after explicit user action. Notes and evidence remain in browser-controlled storage until exported or deleted.

See `PRIVACY_AND_CAPTURE_SAFETY.md` before preserving private or sensitive pages.

## Storage architecture

The authoritative archive is stored through Tampermonkey so one collection remains available across websites. Small archives use one record. Large archives are divided into globally accessible chunks and reconstructed from a manifest. IndexedDB is used only as an optional origin-local cache because browser IndexedDB is scoped by website origin.

Keep external JSON backups. Browser extension storage is practical, but it should not be treated as the only long-term copy of important research.

## Browser support

The release is validated in current Chromium through automated browser tests. It uses standards available in current desktop Chrome, Edge, and Firefox-class browsers, but browser-extension implementations differ. Best-effort DOM renderings, storage quotas, and cross-origin behavior can vary by browser and page.

## Important limitations

- Viewport and element images are DOM renderings, not privileged browser screenshots.
- Cross-origin images, iframes, video, protected canvases, browser chrome, and closed shadow roots may be omitted.
- Page comparison is descriptive and approximate.
- Durable anchors cannot survive every redesign.
- Habitat Lens is an observational aid, not a complete accessibility, privacy, or security audit.
- Large evidence payloads consume extension storage quickly.
- Static publication files may contain copyrighted, private, or time-sensitive material.

## Package contents

- `internet-field-guide.user.js` — installable userscript
- `README.md` — project and release overview
- `USER_GUIDE.md` — practical workflows
- `ARCHIVE_FORMAT.md` — stable archive format contract
- `PRIVACY_AND_CAPTURE_SAFETY.md` — capture and publication guidance
- `CHANGELOG.md` — release history
- `TESTING.md` — validation record
- `SHA256SUMS.txt` — release file hashes
- `samples/internet-field-guide-sample-archive-v1.json` — importable example notebook with three fictional specimens, one expedition, durable anchors, relationships, and hashed evidence
- `tests/` — self-contained browser fixtures

## Release status

v1.0.0 is the first stable release. The archive format and migration path are now treated as compatibility boundaries. Future releases may add capabilities, but they should preserve importability of v1 archives.
