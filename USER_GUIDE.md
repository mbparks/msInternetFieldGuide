# INTERNET FIELD GUIDE User Guide

## 1. Capture a page-level observation

Open the guide and choose **Field note**. Record the page as a whole when the interesting feature is not limited to one element.

A strong observation describes what is present:

> A full-screen subscription dialog appears before the article body and covers most of the viewport.

A separate interpretation may state:

> The sequence appears to prioritize email acquisition over immediate article access.

Avoid asserting intent that the evidence cannot establish.

## 2. Capture selected text

1. Select text on the webpage.
2. Open the guide.
3. Choose **Highlight**.
4. Complete and save the specimen.

The guide records the exact quote, surrounding context, and multiple recovery anchors. When the page changes, the annotation is restored using the strongest available method. Orphaned highlights can be manually reattached to a new selection.

## 3. Mark an interface element

1. Choose **Mark element**.
2. Click the target on the page.
3. Add the observation and save.

Element annotations preserve selectors, semantic roles, accessible names, nearby text, and structural context. Use **Locate** from the cabinet to return to a restored mark.

## 4. Use Habitat Lens

Open **Habitat Lens** or press `Alt+Shift+L`.

Easy mode shows the most useful layers. Advanced mode exposes all layers and controls. Click a highlighted region to inspect element facts, then capture the finding or create a complete page survey.

A survey can be saved in page history, attached to an expedition, or converted into a specimen.

## 5. Start an expedition

An expedition connects observations around a question.

1. Open **Expeditions**.
2. Name the expedition.
3. Write the research question.
4. Create and activate it.
5. Browse and collect specimens normally.

New specimens are assigned to the active expedition automatically. Pause an expedition when browsing outside its scope. Complete it when the investigation is ready for a report.

## 6. Preserve evidence

Open or create a specimen and expand **Evidence and preservation**.

Available capture methods include:

- Attached image
- Viewport rendering
- Element rendering
- HTML fragment
- Readable page text
- Page metadata
- Resource manifest

Each new evidence record receives a SHA-256 hash. Use **Verify evidence hashes** in Settings to recompute stored payloads and identify unexpected changes.

## 7. Revisit a page

Use **Capture page** or **Check page now** to create a fingerprint and checkpoint. When the page is revisited, the guide compares structural counts and normalized visible text with the prior checkpoint.

The result is reported as changed, stable, or unchecked. It is evidence of observable difference, not an explanation for why the page changed.

## 8. Organize the cabinet

The archive supports:

- Full-text search
- Type, confidence, revisit, and expedition filters
- Pagination
- Multi-select
- Batch tags
- Batch expedition assignment
- Batch revisit scheduling
- Archive status
- Undoable deletion

Use **Collection** for descriptive summaries and review queues. Duplicate groups are suggestions for review, not automatic merges.

## 9. Repair an annotation

When a highlight or element cannot be restored, its card displays **Anchor lost**.

For text:

1. Open the specimen.
2. Select the replacement text on the page.
3. Choose **Reattach to selected text**.

For an element:

1. Open the specimen.
2. Choose **Pick replacement element**.
3. Click the new target.

The old specimen identity and research history are retained.

## 10. Back up and move the archive

Use **Export stable JSON archive** for the primary backup. The export contains complete editable data and an archive hash.

To move data to another browser:

1. Install INTERNET FIELD GUIDE.
2. Open the cabinet’s Export panel.
3. Choose **Import JSON archive**.
4. Review the import preview.
5. Confirm the merge.

An automatic restore point is created before import. When a v1 JSON hash does not match, the guide warns before merging.

## 11. Create a portable viewer

Choose **Export portable archive viewer**. The resulting HTML file:

- Contains the full archive
- Makes no automatic network requests
- Opens without Tampermonkey
- Supports search and filters
- Shows specimen details and evidence metadata
- Can download its embedded JSON

Treat the portable file as private unless you have reviewed its contents for publication.

## 12. Recover from a mistake

- Deleted specimens can be restored during the undo window.
- Imports, repairs, restores, and full clears create restore points where appropriate.
- Settings can create a manual restore point at any time.
- **Validate structure** finds broken references, duplicate IDs, missing payloads, and missing hashes.
- **Repair archive** normalizes records and removes broken references after creating a backup.

Always keep separate JSON backups for important collections.
