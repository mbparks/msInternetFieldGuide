# Testing INTERNET FIELD GUIDE v1.0.0

## Static validation

```text
node --check internet-field-guide.user.js
```

Result: passed.

## Automated browser environment

Interaction suites ran in headless Chromium through Playwright. Test fixtures mock Tampermonkey storage and menu APIs while executing the complete userscript inside ordinary webpages.

No uncaught page errors were accepted.

## Cumulative regression coverage

### v0.2 field notebook and revisit workflow

- Schema migration
- Page-note save
- Attached evidence
- Baseline creation
- Change detection
- Checkpoint history
- Cabinet mode
- Publication HTML export
- Revisit indicators

### v0.3 expeditions and trails

- Legacy migration
- Expedition creation and activation
- Automatic specimen assignment
- Relationships and backlinks
- Discovery trail rendering
- Markdown and HTML reports
- Expedition filtering and completion

### v0.4 Habitat Lens

- Lens activation
- Overlay rendering
- Fixed-overlay detection
- Finding inspection
- Survey creation and specimen capture
- Advanced layer settings

### v0.5 durable annotations

- Normalized quote restoration
- Semantic element restoration
- Orphan detection
- Manual highlight repair
- Manual element repair

### v0.6 evidence and preservation

- Legacy evidence normalization
- Text, HTML, metadata, and resource captures
- Viewport-rendering fallback
- SHA-256 evidence generation
- External archive references
- Validation and evidence-index export

### v0.7–v0.9

- Custom taxonomy
- Batch organization
- Collection summaries and review queues
- Easy and Advanced workspace switching
- Command palette
- Undoable deletion
- Reduced motion
- Import cleanup after rerender

## v1.0 focused coverage

- Schema 10 migration
- Stable archive ID creation and persistence
- Archive format version 1 metadata
- Stable JSON manifest
- Archive-level SHA-256 export hash
- CSV specimen index
- Portable viewer generation
- Portable viewer search/detail runtime
- Full evidence-hash recomputation
- Modified-archive integrity warning
- Refusal to merge a tampered archive when the warning is declined
- HTTP/HTTPS-only handling for imported source links
- Accessible drawer semantics and focus restoration
- Import of the included sample archive without an integrity warning
- Sample evidence SHA-256 verification and source-archive history recording

## Scale and recovery coverage

A generated archive containing 130 large specimens and approximately 2.86 million serialized characters was imported successfully. The global Tampermonkey persistence engine divided it into nine chunks, reconstructed it from the manifest, and rendered paginated cabinet navigation.

Global restore-point creation also passed with schema 10 state.

## Visual review

The open archive workflow was rendered at:

- Desktop: 1440 × 1000
- Mobile: 390 × 844

The drawer, navigation, filters, batch controls, cards, footer, and version indicator remained accessible without horizontal overflow inside the instrument.

## Environment limitations

Only Chromium was available in the build environment. The script avoids browser-specific extension APIs beyond the Tampermonkey-compatible `GM_*` interface, but final behavior can still vary with browser extension implementation, storage quotas, page security policy, and cross-origin content.
