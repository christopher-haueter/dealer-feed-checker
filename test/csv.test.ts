import assert from "node:assert/strict";
import { test } from "node:test";
import { readTable, writeTable } from "../src/csv.ts";

test("quotes, commas, doubled quotes and line breaks inside a value", () => {
  const t = readTable('id,text\r\n1,"a, ""b""\nc"\r\n2,plain\r\n');
  assert.equal(t.rows[0]?.cells.text, 'a, "b"\nc');
  assert.deepEqual(t.rows.map((r) => r.line), [2, 4], "line numbers point at the original file");
});
test("finds semicolons and tabs, and drops a byte order mark", () => {
  assert.deepEqual(readTable("\uFEFFa;b\n1;2").headers, ["a", "b"]);
  assert.deepEqual(readTable("a\tb\n1\t2").rows[0]?.cells, { a: "1", b: "2" });
});
test("two columns with one name both survive", () => assert.deepEqual(readTable("Price,Price\n1,2").rows[0]?.cells, { Price: "1", "Price (2)": "2" }));
test("a short row is reported, not hidden", () => assert.match(readTable("a,b,c\n1,2").notes[0] ?? "", /Line 2 has 2 values for 3 columns/));
test("an open quote, an empty file and a file with one column are refused", () => {
  assert.throws(() => readTable('a,b\n1,"2'), /never closes/);
  assert.throws(() => readTable("  \n"), /empty/);
  assert.throws(() => readTable("just text\nmore"), /at least two columns/);
});
test("what is written can be read back", () => {
  const row = { a: 'x, "y"', b: "two\nlines" };
  assert.deepEqual(readTable(writeTable(["a", "b"], [row])).rows[0]?.cells, row);
});
