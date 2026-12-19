#!/usr/bin/env bun
/**
 * One-shot: move ordering off "Ordered members" type-table membership onto story edges.
 *
 * - Scene order → `order` on each Scene → Part edge (sparse 10, 20, … per Part, in today's
 *   ordered-member sequence). A Part-less scene with an order joins the Part of its nearest
 *   ordered neighbour in the same Product.
 * - Part order → `order` on its Product → Part edge.
 * - Product order / subtitle → Product node properties.
 * - Deletes every Ordered-members edge and every direct Scene → Product edge (a scene's book is
 *   its Part's book), removes both relationship types, and repoints views, table schemas,
 *   dynamic properties and the Articles query.
 *
 * Usage (from the workbench): scripts/run-in-tome.sh /opt/marloth-story/scripts/migrate-ordering-to-story-edges.ts [--dry-run]
 * Then rebuild the cache: scripts/marloth-content-sync.sh
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ContentStore } from "../../tome/packages/tome-flatfile/src/content/store";
import type { RelationshipEntry } from "../../tome/packages/tome-flatfile/src/content/relationships-file";
import { CORE_IS_A_TYPE_ID } from "../../tome/packages/tome-graph-interfaces/src/core-ontology";

const IS_A = CORE_IS_A_TYPE_ID;
const ORDERED_MEMBERS = "01KXBNPNJDENZ9BXN5BYZ7JKPY";
const SCENE_PRODUCT = "01KXBNPNJDENZ9BXN5BYZ7JKQD"; // a = Product, b = Scene
const SCENE_PART = "01KXBNPNJDENZ9BXN5BYZ7JKQB"; // a = Scene, b = Part
const PRODUCT_PARTS = "01KXBNPNJDENZ9BXN5BYZ7JKQ5"; // a = Product, b = Part

const SCENES = "01KWN86X6MFZQAJ1V36T9592EA";
const PARTS = "01KWN86X6NJZMP5ZESZTNDXXZQ";
const PRODUCTS = "01KWN86X6NJZMP5ZESZTNDXXYT";
const ARTICLES_NODE = "01KWN86X6NJZMP5ZESZTNDXXZH";

const dryRun = process.argv.includes("--dry-run");
const contentDir = resolve(import.meta.dir, "../content");
const modelPath = (name: string) => resolve(contentDir, "model", name);
const store = new ContentStore(contentDir);

const live = store.readRelationshipsFile().relationships;
const archived = store.readArchivedRelationships();

function title(id: string): string {
  const value = store.readNode(id)?.properties.title;
  return typeof value === "string" && value.trim() ? value.trim() : id;
}

function numericOrder(value: unknown): number | null {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const ofType = (type: string) => live.filter((entry) => entry.type === type);

/** Ordered-member scalars per member, by type table. */
const orderedProps = new Map<string, Map<string, Record<string, unknown>>>();
for (const entry of ofType(ORDERED_MEMBERS)) {
  if (!orderedProps.has(entry.a)) orderedProps.set(entry.a, new Map());
  orderedProps.get(entry.a)!.set(entry.b, entry.properties ?? {});
}
const sceneOrder = (id: string) => numericOrder(orderedProps.get(SCENES)?.get(id)?.order);

const scenePartEdges = new Map<string, RelationshipEntry[]>();
for (const entry of ofType(SCENE_PART)) {
  scenePartEdges.set(entry.a, [...(scenePartEdges.get(entry.a) ?? []), entry]);
}
const productOfPart = new Map<string, RelationshipEntry>();
for (const entry of ofType(PRODUCT_PARTS)) {
  if (productOfPart.has(entry.b)) throw new Error(`Part ${title(entry.b)} has several Products`);
  productOfPart.set(entry.b, entry);
}
const directProducts = new Map<string, string[]>();
for (const entry of ofType(SCENE_PRODUCT)) {
  directProducts.set(entry.b, [...(directProducts.get(entry.b) ?? []), entry.a]);
}

const report: string[] = [];
const sceneIds = [...(orderedProps.get(SCENES)?.keys() ?? [])];

// 1. Place Part-less scenes that have an order beside their nearest ordered neighbour.
const newPartEdges: RelationshipEntry[] = [];
const unassigned: string[] = [];
for (const sceneId of sceneIds) {
  if (scenePartEdges.has(sceneId)) continue;
  const order = sceneOrder(sceneId);
  const products = directProducts.get(sceneId) ?? [];
  if (order === null || products.length !== 1) {
    unassigned.push(sceneId);
    continue;
  }
  const neighbours = sceneIds
    .filter((id) => id !== sceneId && sceneOrder(id) !== null && scenePartEdges.has(id))
    .filter((id) => {
      const part = scenePartEdges.get(id)![0]!.b;
      return productOfPart.get(part)?.a === products[0];
    })
    .sort((x, y) => Math.abs(sceneOrder(x)! - order) - Math.abs(sceneOrder(y)! - order));
  const below = neighbours.find((id) => sceneOrder(id)! <= order);
  const neighbour = below ?? neighbours[0];
  if (!neighbour) {
    unassigned.push(sceneId);
    continue;
  }
  const part = scenePartEdges.get(neighbour)![0]!.b;
  const entry: RelationshipEntry = { a: sceneId, b: part, type: SCENE_PART, properties: { ordinal: 0 } };
  newPartEdges.push(entry);
  scenePartEdges.set(sceneId, [entry]);
  report.push(`placed "${title(sceneId)}" (order ${order}) in Part "${title(part)}" beside "${title(neighbour)}"`);
}

// 2. Stamp scene order per Part, in today's sequence (order ascending, nulls last, then title).
const scenesByPart = new Map<string, string[]>();
for (const [sceneId, edges] of scenePartEdges) {
  for (const edge of edges) scenesByPart.set(edge.b, [...(scenesByPart.get(edge.b) ?? []), sceneId]);
}
const sceneEdgeWrites: RelationshipEntry[] = [];
for (const [partId, scenes] of scenesByPart) {
  scenes.sort((x, y) => {
    const ox = sceneOrder(x);
    const oy = sceneOrder(y);
    if (ox !== oy) {
      if (ox === null) return 1;
      if (oy === null) return -1;
      return ox - oy;
    }
    return title(x).localeCompare(title(y), undefined, { sensitivity: "base" });
  });
  scenes.forEach((sceneId, index) => {
    const edge = scenePartEdges.get(sceneId)!.find((e) => e.b === partId)!;
    sceneEdgeWrites.push({
      ...edge,
      properties: { ...(edge.properties ?? {}), order: String((index + 1) * 10) },
    });
  });
}

// 3. Part order → Product → Part edge.
const partEdgeWrites: RelationshipEntry[] = [];
for (const [partId, props] of orderedProps.get(PARTS) ?? []) {
  const edge = productOfPart.get(partId);
  if (!edge) {
    report.push(`Part "${title(partId)}" has no Product; its order ${String(props.order)} is dropped`);
    continue;
  }
  if (numericOrder(props.order) === null) continue;
  partEdgeWrites.push({
    ...edge,
    properties: { ...(edge.properties ?? {}), order: String(props.order) },
  });
}

// 4. Product order / subtitle → node properties.
const productPatches: { id: string; patch: Record<string, unknown> }[] = [];
for (const [productId, props] of orderedProps.get(PRODUCTS) ?? []) {
  const patch: Record<string, unknown> = {};
  const order = numericOrder(props.order);
  if (order !== null) patch.order = order;
  if (typeof props.subtitle === "string" && props.subtitle.trim()) patch.subtitle = props.subtitle;
  if (Object.keys(patch).length > 0) productPatches.push({ id: productId, patch });
}

const otherOrderedTables = [...orderedProps.keys()].filter(
  (id) => id !== SCENES && id !== PARTS && id !== PRODUCTS,
);
if (otherOrderedTables.length > 0) {
  throw new Error(`Ordered members on unexpected tables: ${otherOrderedTables.join(", ")}`);
}

const deletions = [...live, ...archived].filter(
  (entry) => entry.type === ORDERED_MEMBERS || entry.type === SCENE_PRODUCT,
);

console.log(`${dryRun ? "[dry-run] " : ""}migrate-ordering-to-story-edges`);
console.log(`  Ordered-members edges removed: ${deletions.filter((e) => e.type === ORDERED_MEMBERS).length}`);
console.log(`  Scene → Product edges removed: ${deletions.filter((e) => e.type === SCENE_PRODUCT).length}`);
console.log(`  Scene → Part edges stamped:    ${sceneEdgeWrites.length} (${newPartEdges.length} new)`);
console.log(`  Product → Part edges stamped:  ${partEdgeWrites.length}`);
console.log(`  Products updated:              ${productPatches.length}`);
for (const line of report) console.log(`  ${line}`);
console.log(`  Scenes left without a Part (Unassigned tab): ${unassigned.length}`);
for (const id of unassigned) console.log(`    - ${title(id)}`);

if (dryRun) process.exit(0);

// --- Data ---
for (const entry of [...sceneEdgeWrites, ...partEdgeWrites]) store.writeRelationshipEntry(entry);
for (const { id, patch } of productPatches) store.mergeNodeProperties(id, patch);
for (const entry of deletions) store.deleteRelationship(entry.a, entry.b, entry.type);

// --- Model (raw JSON keeps unrelated formatting untouched) ---
function editJson(name: string, edit: (doc: any) => void): void {
  const path = modelPath(name);
  const doc = JSON.parse(readFileSync(path, "utf-8"));
  edit(doc);
  // The model files escape non-ASCII (`\ud83d\udc65`); keep that so diffs stay minimal.
  const text = JSON.stringify(doc, null, 2).replace(
    /[\u007f-\uffff]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  writeFileSync(path, `${text}\n`);
}

editJson("associations.json", (doc) => {
  delete doc.associations[ORDERED_MEMBERS];
  delete doc.associations[SCENE_PRODUCT];
});

editJson("views.json", (doc) => {
  for (const view of doc.views) {
    if (view.association !== ORDERED_MEMBERS) continue;
    view.association = IS_A;
    if (view.nodeId === SCENES && view.presentation) {
      const p = view.presentation;
      p.scope = { viaGroups: true, sortProperty: "order", unassignedTitle: "No Part" };
      p.sequence = { ...p.sequence, memberToSequenceComposite: SCENE_PART };
    }
  }
});

editJson("table-schemas.json", (doc) => {
  for (const [tableId, table] of Object.entries<any>(doc.tables)) {
    table.columns = table.columns.filter(
      (column: any) =>
        column.association !== SCENE_PRODUCT &&
        // Scene order lives on the Part edge now; the member scalar column has no data.
        !(tableId === SCENES && column.key === "order"),
    );
  }
});

editJson("dynamic-properties.json", (doc) => {
  for (const set of doc.columnSets ?? []) {
    const params = set.params ?? {};
    if (params.scene_product_composite !== SCENE_PRODUCT) continue;
    delete params.scene_product_composite;
    delete params.product_edge_label;
    params.scene_part_composite = SCENE_PART;
    params.part_product_composite = PRODUCT_PARTS;
  }
});

// Articles = nodes outside every membership: exclude typed instances / type tables via is-a.
{
  const path = resolve(contentDir, "data/nodes/JZ", `${ARTICLES_NODE}.md`);
  const raw = readFileSync(path, "utf-8")
    .replaceAll(ORDERED_MEMBERS, IS_A)
    .replaceAll("OrderedMembers", "TypedMembers")
    .replaceAll("OrderedHubs", "TypedHubs")
    .replaceAll("ordered_members", "typed_members")
    .replaceAll("ordered_hubs", "typed_hubs");
  writeFileSync(path, raw);
}

console.log("Done. Rebuild the cache: scripts/marloth-content-sync.sh");
