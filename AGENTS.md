# AGENTS Guide

## Project purpose

This workspace supports a **design-heavy, highly traceable** writing process for the Marloth trilogy (Book 1 is complete; Book 2 is in active design) and related creative work. Core goals:

1. Write the Marloth books with rigorous design before and during drafting.
2. Maintain **traceability** between finished prose, design decisions, principles, motivation, and inspirations.
3. Pioneer a composite of subgenres and writing techniques.
4. Capture general writing and design ideas that may benefit others later.

The git-tracked design corpus in `./content/` is a property graph: node markdown and relationship instances under `content/data/`, workspace model JSON under `content/model/`, with a local SQLite cache under `./data/` for fast queries.

> **Dev environment:** Work in the **silentorb-workbench** agent container (`scripts/agent claude`, or any workbench script from the host) for editor, tests, and static site builds. Workbench scripts and VS Code tasks live there; this repo's tasks cover content sync and validation only.

## Project Context

- This repository contains the Marloth Story project, related to the Marloth series of fantasy novels and overlapping game-design work.
- Keep updates aligned with the repository's current scope and documentation.
- The `./docs` directory contains meta information about the design of this workspace, mostly intended for AI agents. Authoritative **project feature** specs for Tome tooling live in the sibling **`tome`** repo at `../tome/docs/features/` (`/opt/tome/docs/features/` in the silentorb-workbench agent container). Marloth-specific deploy docs remain in [`docs/features/static-website-deploy.md`](./docs/features/static-website-deploy.md). The **design ontology** lives at [`docs/ontology.md`](./docs/ontology.md).
- The `./content` directory is the **canonical store root**: `content/data/nodes/{shard}/{nodeId}.md` per live node (archived under `content/archive/nodes/`); `content/data/relationships/{shard}/{digest}.json` per live relationship (archived under `content/archive/relationships/`); `content/model/` holds `associations.json`, `schema.json`, `table-schemas.json`, `views.json`, `dynamic-properties.json`, and `extensions.json`.
- The `./data/tome.sqlite` file is a **local query cache** (gitignored; legacy `data/marloth.sqlite` may still exist). It is rebuilt from `./content` on editor API startup and via `bun run content:sync`.
- TypeScript domain scripts live under `./scripts/`; Tome packages (`tome-db`, `tome-flatfile`, `tome-sqlite`, `tome-editor`, `tome-static-site`) live in the sibling **`tome`** repository. In silentorb-workbench, the inner **`tome` Compose service** (`scripts/compose up -d tome`) runs `editor:dev` (not this repo directly).
- The `./exports/` directory holds **archival** legacy export archives (`.zip` or unpacked trees). Use them only as a reference when data is missing from the graph—not as the primary update path (see **Graph data workflow** below).
- All external dependencies and tooling installs should be performed within the silentorb-workbench agent container. The **`tome` Compose service** runs the editor against this repo's `content/`. After changing `package.json` or `bun.lock` in tome, run `scripts/compose restart tome` (it reinstalls into the shared node_modules volume); after changing tome's `docker/Dockerfile.dev`, run `scripts/compose rebuild tome`. Do not run `bun install` manually on the host.

## Terminology


| Term                      | Meaning                                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project feature**       | A workspace capability documented in the sibling **`tome`** repo under `docs/features/` (e.g. tome-db, tome-editor). Use this phrase when discussing tooling or agent specs—not graph nodes. |
| **Node**                  | Any entity in the design graph (SQLite `nodes` table). Replaces legacy *record* / *vertex* in docs and API.                                                       |
| **Relationship**          | A link between two nodes with a **relationship type** and properties. One JSON file per edge under `content/data/relationships/` (archive under `content/archive/relationships/`); SQLite cache expands to directed projections. |
| **Relationship type**     | Registry definition for a kind of relationship (ULID + perspectives + traits + optional endpoints). Canonical term in agent prose. On disk the legacy filename/key is still `associations.json` / `associations` — see tome `docs/features/tome-db.md`. |
| **Association**           | On-disk legacy naming only (`associations.json`, JSON key `associations`, content-model fields named `"association"`). Do not use for the concept in new prose. Also reserved for a possible future node-type pairing concept (not implemented). |
| **Page**                  | UI representation of a node in the editor (`NodePageView`, page title, sections, `getNodePageDetail`). Not the same as a raw export file.                      |
| **Feature** (unqualified) | A **design node** (story/game feature idea), usually under `Marloth/Features/`, unless context clearly means a project feature.                                   |
| **Schema**                | Git-tracked relationship rules in `content/model/schema.json` (allowed target types per relationship type). Not SQLite DDL. Endpoint pairing for relationship types lives on `associations.json` `endpoints`. |
| **Type table**            | Any node used as an `IS_A` target and/or declared in `content/model/table-schemas.json`—not a permanent import label.                                          |


## Data modeling direction

The design corpus already separates nodes somewhat by **product** (books, game design, and related work share inspirations and structure). Expect the graph to be sliced along **multiple dimensions** over time—not only product.

**Future (not yet implemented):** some relationships should be **weighted**, not boolean. Example: a feature–inspiration link might be strong for one inspiration and weak for another. Current relationships are all-or-nothing; weights will likely live as numeric properties on relationships (e.g. `weight`) when implemented.

## Graph data workflow

The `./content/` tree is **authoritative and git-tracked**. The original import was a one-time migration path; ongoing work **must** edit content files (or use tooling that writes them). `TOME_CONTENT_PATH` (or legacy `MARLOTH_CONTENT_PATH`) points at the **content root** (`./content`), not `content/data`.


| Task                                 | Do                                                                                                                            | Do not                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Add or edit nodes, bodies, titles    | Edit `content/data/nodes/{shard}/{nodeId}.md` (or `content/archive/nodes/…`) or use the Tome editor / `ContentStore` (`tome-flatfile` / `tome-db` in sibling **tome** repo)                            | Edit `data/tome.sqlite` (or legacy `data/marloth.sqlite`) directly              |
| Add or edit relationships            | Edit `content/data/relationships/**/*.json` (or `content/archive/relationships/…`), `content/model/associations.json`, or use editor / `ContentStore` mutation APIs | Duplicate relationships in node markdown files   |
| Dynamic property bindings               | Edit `content/model/dynamic-properties.json` or run `bun scripts/seed-dynamic-properties.ts`                                          | Use removed `dynamic_`* SQLite overlay tables    |
| Extension registration               | Edit `content/model/extensions.json` ([extensions.md](../tome/docs/features/extensions.md))                                  | Hard-code extension modules in tome-editor       |
| Table view tabs (custom / generated) | Edit `content/model/views.json` or use editor tab CRUD                                                                        | Rely on removed per-node view frontmatter (legacy) |
| Refresh local cache                  | `bun run content:sync` or start `editor:api` (rebuilds cache + watches `./content`)                                           | Commit `data/tome.sqlite`                     |
| One-time SQLite → content            | `bun run content:export` (from existing `data/tome.sqlite` or legacy `data/marloth.sqlite` if present)                                                     | —                                                |
| Data only in `./exports/`            | Mine archive and upsert into `./content` (same mapping rules as legacy import)                                                | Run a bulk re-import / `--clean`          |


See the sibling **tome** repo [`docs/features/tome-db.md`](../tome/docs/features/tome-db.md) for file formats and API.

## Working Conventions

- Make focused changes that address the requested task only.
- Avoid unrelated refactors unless they are required to complete the task safely.
- Prefer small, incremental edits that are easy to review.
- **Regression tests:** When fixing a bug in table views (database tables, relation tables, Properties section, composed/grouped table presentations, dynamic fields, or related API endpoints), add a regression test in the same change that would have failed before the fix. Seed test relationships using **relationship types** from `content/model/associations.json` (via `ContentStore` / `seedTestCompositeRelationships`) when the bug involves graph traversals — do not rely only on direct `db.upsertRelationship` with legacy unidirectional types. Do not close a bug fix without a test unless the user explicitly waives it.
- **Script language:** agentic scripts created for this project should use **TypeScript** (Bun) by default — place durable tooling under `packages/` with tests and a shell wrapper in `scripts/` when appropriate. **One-off temporary scripts** (exploratory, throwaway, not intended to be maintained) may still be written in Python.

## Implementation Expectations

- Read existing files before editing to preserve intent and style.
- Keep assumptions explicit in commit or PR notes when behavior is unclear.
- Run relevant checks or tests when changing code, if such checks are available.
- Add self-documentation to files under `./docs` when making agent-relevant updates.

## Feature documentation

Authoritative design specs for **project features** live in the sibling **`tome`** repo (`../tome/docs/features/`). Marloth-specific deploy documentation stays in [`docs/features/static-website-deploy.md`](./docs/features/static-website-deploy.md).

**Do not read all feature docs by default.** When your task matches a row, read only that file (and the package `AGENTS.md` if editing that package). Treat the feature doc as the source of truth over implementation when they disagree—update code or the doc explicitly.

For **design data** (what nodes mean, how they relate conceptually), read `[docs/ontology.md](./docs/ontology.md)` **in addition to** schema-specific docs below.


| If your task involves…                                                 | Read                                                                                                                                                           |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design domain model, node types, relationships, traceability           | `[docs/ontology.md](./docs/ontology.md)`                                                                                                                       |
| SQLite property graph, `data/tome.sqlite`, `tome-db` | [`../tome/docs/features/tome-db.md`](../tome/docs/features/tome-db.md) (+ ontology when interpreting data) |
| Sets (`set` trait, type tables, archive hub) | [`../tome/docs/features/sets.md`](../tome/docs/features/sets.md) |
| Web markdown editor, `tome-editor` | [`../tome/docs/features/tome-editor.md`](../tome/docs/features/tome-editor.md) |
| Tome HTTP / editor API shape (use-case endpoints) | [`../tome/docs/features/web-api-design.md`](../tome/docs/features/web-api-design.md) |
| Working on the corpus from Claude Desktop (Tome MCP) | [`../tome/docs/features/tome-mcp.md`](../tome/docs/features/tome-mcp.md) |
| Graph Explorer, LOD layers, anchor-scoped graph viz | [`../tome/docs/features/graph-explorer.md`](../tome/docs/features/graph-explorer.md) |
| Editing story/design content in the graph | [`docs/ontology.md`](./docs/ontology.md) + [`../tome/docs/features/tome-db.md`](../tome/docs/features/tome-db.md) |
| Table presentation: scope tabs, row groups, drag-and-drop reorder | [`../tome/docs/features/table-presentation.md`](../tome/docs/features/table-presentation.md) |
| Dynamic properties, computed columns | [`../tome/docs/features/dynamic-properties.md`](../tome/docs/features/dynamic-properties.md) + [`../tome/docs/dynamic-properties/`](../tome/docs/dynamic-properties/) |
| Table view tabs, `views.json` | [`../tome/docs/features/views.md`](../tome/docs/features/views.md) |
| Type table columns, `table-schemas.json` | [`../tome/docs/features/table-schemas.md`](../tome/docs/features/table-schemas.md) |
| Static website generation (Astro) | [`../tome/docs/features/static-website.md`](../tome/docs/features/static-website.md) |
| Static website deploy (GitHub Actions → S3/CloudFront) | [`docs/features/static-website-deploy.md`](./docs/features/static-website-deploy.md) |


See also [`../tome/docs/features/README.md`](../tome/docs/features/README.md) for the feature-doc template.

## Refactoring guides

Multi-session migration specs (agent-oriented). Start at the overview; do not read every session doc by default.

| If your task involves… | Read |
| --- | --- |
| Marloth → Tome decoupling (workspace config migration) | [`docs/refactoring/00-overview.md`](./docs/refactoring/00-overview.md) |

## Future Expansion

- Architecture overview
- Standard test and validation commands
- Language/framework-specific coding conventions

