# INTERNET FIELD GUIDE Archive Format

## Compatibility contract

v1.0.0 defines:

- Userscript release: `1.0.0`
- Internal schema: `10`
- Portable archive format: `internet-field-guide-archive`
- Archive format version: `1`

Future versions should continue importing format version 1. New fields may be added. Readers should ignore unknown fields and preserve them where practical.

## Top-level stable JSON structure

```json
{
  "format": "internet-field-guide-archive",
  "formatVersion": 1,
  "app": "INTERNET FIELD GUIDE",
  "releaseVersion": "1.0.0",
  "exportedAt": "2026-08-02T21:00:00.000Z",
  "schemaVersion": 10,
  "archiveMeta": {},
  "manifest": {},
  "specimens": [],
  "pages": {},
  "expeditions": [],
  "trailEntries": [],
  "customTaxonomy": {},
  "integrity": {}
}
```

## `archiveMeta`

- `format` — archive format identifier
- `formatVersion` — archive format version
- `archiveId` — persistent archive identity
- `createdAt` — archive creation timestamp
- `updatedAt` — latest local archive write
- `lastOpenedWith` — latest userscript release that normalized the archive
- `lastSchemaVersion` — latest internal schema
- `importHistory` — bounded record of merged archives

The archive ID remains stable across normal upgrades and exports. Clearing the complete archive starts a new identity.

## `manifest`

The manifest summarizes:

- Specimens
- Expeditions
- Pages
- Trail entries
- Domains
- Evidence records
- Evidence payload bytes
- Approximate serialized state bytes

These values are descriptive and may be recomputed by a reader.

## `integrity`

Stable JSON exports include:

```json
{
  "algorithm": "SHA-256",
  "hash": "…",
  "scope": "archive-records"
}
```

The hash is calculated over compact JSON containing, in order:

1. `archiveMeta`
2. `specimens`
3. `pages`
4. `expeditions`
5. `trailEntries`
6. `customTaxonomy`

The export wrapper, manifest, export timestamp, and integrity object itself are outside the hash scope.

## Evidence integrity

Individual evidence records may include:

- `hashAlgorithm: "SHA-256"`
- `hash`
- `dataUrl` or `content`
- `mime`
- `kind`
- `size`
- `captureMethod`
- `sourceUrl`
- `createdAt`
- `meta`

The evidence hash covers `dataUrl`, `content`, or serialized `meta`, in that priority order.

## Import behavior

- Legacy arrays and v0.x archive objects remain importable.
- Stable archives with a mismatched SHA-256 hash trigger a warning.
- Imports merge by specimen and expedition ID.
- An automatic restore point is created before merging.
- Custom taxonomy terms are unioned.
- Trail history is deduplicated by ID and bounded.
- The receiving archive keeps its own archive ID and records the source archive in import history.

## Storage representation

The browser’s authoritative local state may be stored as one Tampermonkey value or as a manifest plus numbered chunks. Chunking is an implementation detail and is not part of the portable archive format.
