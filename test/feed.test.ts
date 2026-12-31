import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readTable } from "../src/csv.ts";
import { checkFeed } from "../src/check.ts";
import { compareFiles } from "../src/changes.ts";
import { columnFor } from "../src/fields.ts";
import { approve, changeColumn, changeFixed, emptyFeed, openFile, reject } from "../src/feed.ts";
import { suggestMatch } from "../src/match.ts";

const day = (n: number) => ({ name: `Day ${n}`, table: readTable(readFileSync(new URL(`../samples/day-${n}.csv`, import.meta.url), "utf8")) });
const one = () => approve(openFile(emptyFeed(), day(1)));
const two = () => approve(openFile(one(), day(2)));

test("day 1: every column gets a field, and the odd names are marked as Claude's", () => {
  const { match, reasons } = suggestMatch(day(1).table);
  assert.ok(Object.values(match.columns).every(Boolean));
  assert.deepEqual(Object.keys(reasons).filter((h) => reasons[h]!.source === "claude"), ["Retail", "Ext", "Blurb"]);
  assert.deepEqual(match.fixed, { odometer_type: "mi", currency: "USD" });
});
test("day 1: exactly the seven planted problems, on the right lines", () => {
  const feed = openFile(emptyFeed(), day(1));
  const found = checkFeed(day(1).table, feed.draft!).cars.flatMap((c) => c.problems).filter((p) => p.kind !== "cleaned").map((p) => `${p.line} ${p.field}`);
  assert.deepEqual(found, ["5 vin", "6 vin", "7 images", "8 odometer", "9 ask_price", "10 uid", "12 in_stock_date"]);
});
test("nothing is live until a person approves", () => {
  const feed = openFile(emptyFeed(), day(1));
  assert.equal(feed.status, "waiting");
  assert.equal(feed.live.length, 0);
  assert.equal(approve(feed).live.length, 5);
});
test("day 2: stops, finds all four renames by value, and leaves the new column alone", () => {
  const feed = openFile(one(), day(2));
  assert.equal(feed.status, "waiting");
  assert.equal(feed.live.length, 5, "yesterday's cars stay live");
  const c = feed.comparison!.changes;
  assert.deepEqual(c.flatMap((x) => (x.kind === "renamed" ? [`${x.from} > ${x.to}`] : [])), ["Stock # > Unit", "Retail > Internet Special", "Blurb > Web Text", "Pics > Gallery"]);
  assert.deepEqual(c.filter((x) => x.kind === "new"), [{ kind: "new", to: "Floor Plan" }]);
  assert.equal(approve(feed).live.length, 10);
});
test("day 2 rejected: nothing changes", () => {
  const before = one();
  const after = reject(openFile(before, day(2)));
  assert.deepEqual(after.live, before.live);
  assert.equal(after.approved?.file.name, "Day 1");
});
test("day 3: same names, but miles became kilometers", () => {
  const feed = openFile(two(), day(3));
  assert.equal(feed.status, "waiting");
  const change = feed.comparison!.changes[0]!;
  assert.ok(change.kind === "contents" && change.field === "odometer" && change.unit === "km");
  assert.equal(feed.draft!.fixed.odometer_type, "km");
});
test("the same columns again go straight in, with no one asked", () => {
  const again = openFile(two(), day(2));
  assert.equal(again.status, "imported");
  assert.equal(again.automatic, true);
});
test("ordinary price changes on a few cars don't stop the file", () => {
  const t = day(2).table;
  const rows = t.rows.map((r, i) => (i < 4 ? { ...r, cells: { ...r.cells, "Internet Special": "$1,234" } } : r));
  assert.equal(compareFiles(t, two().approved!.match, { ...t, rows }).stop, false);
});
test("a column that is gone stops the file, and approving is refused until it has a source", () => {
  const { table } = day(2);
  const headers = table.headers.filter((h) => h !== "Internet Special");
  const feed = openFile(two(), { name: "x", table: { ...table, headers, rows: table.rows.map(({ line, cells: { "Internet Special": _, ...cells } }) => ({ line, cells })) } });
  assert.ok(feed.comparison!.changes.some((c) => c.kind === "gone" && c.field === "ask_price"));
  assert.equal(approve(feed), feed);
});
test("a column can hold one field, and moving a field frees the old column", () => {
  const feed = changeColumn(openFile(emptyFeed(), day(1)), "Ext", "ask_price");
  assert.equal(feed.draft!.columns.Retail, null);
  assert.equal(columnFor(feed.draft!, "ask_price"), "Ext");
});
test("clearing the currency blocks approval", () => {
  const feed = changeFixed(openFile(emptyFeed(), day(1)), "currency", "");
  assert.equal(approve(feed).status, "waiting");
});
