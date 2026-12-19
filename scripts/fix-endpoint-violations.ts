#!/usr/bin/env bun
/**
 * One-shot: fix relationships whose endpoints don't match their declared types.
 *
 * - Wonderland (parent in 9 Features hierarchy edges) and Tragic compulsion become is-a Features.
 * - Features/Products edges stored the wrong way round (Feature on the Product side) are flipped.
 * - Solutions linked to TWOLD as Features move to Solutions/Products.
 *
 * Usage (from the workbench): scripts/run-in-tome.sh /opt/marloth-story/scripts/fix-endpoint-violations.ts [--dry-run]
 * Then rebuild the cache: scripts/marloth-content-sync.sh
 */
import { resolve } from "node:path";
import { ContentStore } from "../../tome/packages/tome-flatfile/src/content/store";
import type { RelationshipEntry } from "../../tome/packages/tome-flatfile/src/content/relationships-file";
import { CORE_IS_A_TYPE_ID } from "../../tome/packages/tome-graph-interfaces/src/core-ontology";

const IS_A = CORE_IS_A_TYPE_ID;
const FEATURES_PRODUCTS = "01KXBNPNJDENZ9BXN5BYZ7JKQ4"; // a = Product, b = Feature
const SOLUTIONS_PRODUCTS = "01KXBNPNJDENZ9BXN5BYZ7JKQK"; // a = Product, b = Solution

const FEATURES = "01KWN86X6NJZMP5ZESZTNDXY7W";
const TWOLD = "01KWN86X6NJZMP5ZESZTNDXY83";
const WONDERLAND = "01KWN86X6NJZMP5ZESZTNDXXXN";
const TRAGIC_COMPULSION = "01KWN86X6NJZMP5ZESZTNDXXYN";
const CHAOTIC_WORLD = "01KWN86X6MFZQAJ1V36T9592AF";
const TURNED_TABLES = "01KWN86X6MFZQAJ1V36T9592E8";
const SPECTACULAR_CLIMAX = "01KWN86X6NJZMP5ZESZTNDXY2C";

const dryRun = process.argv.includes("--dry-run");
const store = new ContentStore(resolve(import.meta.dir, "../content"));
const live = store.readRelationshipsFile().relationships;

const key = (e: { a: string; b: string; type: string }) => `${e.type}|${e.a}|${e.b}`;
const existing = new Map(live.map((entry) => [key(entry), entry]));
const title = (id: string) => String(store.readNode(id)?.properties.title ?? id);

const removals: RelationshipEntry[] = [];
const additions: RelationshipEntry[] = [];

function add(entry: RelationshipEntry): void {
  if (existing.has(key(entry))) return;
  existing.set(key(entry), entry);
  additions.push(entry);
}

function replace(from: { a: string; b: string; type: string }, to: { a: string; b: string; type: string }): void {
  const old = existing.get(key(from));
  if (!old) return;
  removals.push(old);
  add({ ...to, ...(old.properties ? { properties: old.properties } : {}) });
}

for (const id of [WONDERLAND, TRAGIC_COMPULSION]) add({ a: FEATURES, b: id, type: IS_A });

replace(
  { a: TRAGIC_COMPULSION, b: TWOLD, type: FEATURES_PRODUCTS },
  { a: TWOLD, b: TRAGIC_COMPULSION, type: FEATURES_PRODUCTS },
);
for (const solution of [CHAOTIC_WORLD, TURNED_TABLES]) {
  replace(
    { a: solution, b: TWOLD, type: FEATURES_PRODUCTS },
    { a: TWOLD, b: solution, type: SOLUTIONS_PRODUCTS },
  );
}
replace(
  { a: TWOLD, b: SPECTACULAR_CLIMAX, type: FEATURES_PRODUCTS },
  { a: TWOLD, b: SPECTACULAR_CLIMAX, type: SOLUTIONS_PRODUCTS },
);

const describe = (e: RelationshipEntry) => `${title(e.a)} → ${title(e.b)} (${e.type.slice(-4)})`;
console.log(`${dryRun ? "[dry-run] " : ""}fix-endpoint-violations`);
for (const e of removals) console.log(`  - ${describe(e)}`);
for (const e of additions) console.log(`  + ${describe(e)}`);
if (dryRun) process.exit(0);

for (const e of removals) store.deleteRelationship(e.a, e.b, e.type);
for (const e of additions) store.writeRelationshipEntry(e);
console.log("Done. Rebuild the cache: scripts/marloth-content-sync.sh");
