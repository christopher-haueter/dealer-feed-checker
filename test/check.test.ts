import assert from "node:assert/strict";
import { test } from "node:test";
import { readTable } from "../src/csv.ts";
import { checkFeed, readDate, readWholeNumber, vinCheckDigit } from "../src/check.ts";
import type { Match } from "../src/fields.ts";

const headers = ["uid", "vin", "year", "make", "model", "odometer", "ask_price", "description", "url", "images", "location"] as const;
const match: Match = { columns: Object.fromEntries(headers.map((h) => [h, h])), fixed: { odometer_type: "mi", currency: "USD" } };
const photos = [1, 2, 3, 4, 5].map((n) => `https://d.example/${n}.jpg`).join("|");
const good = { uid: "1", vin: "11111111111111111", year: "1995", make: "Ford", model: "F-150", odometer: "1000", ask_price: "5000", description: "Runs.", url: "https://d.example/1", images: photos, location: "Austin, TX" };
const check = (...cars: Partial<typeof good>[]) => checkFeed(readTable([headers.join(), ...cars.map((c) => headers.map((h) => `"${({ ...good, ...c })[h]}"`).join())].join("\n")), match);
const texts = (c: Partial<typeof good>): string[] => check(c).cars[0]!.problems.filter((p) => p.kind !== "cleaned").map((p) => `${p.kind}: ${p.text}`);

test("a good car passes", () => { assert.equal(check({}).ready, 1); assert.deepEqual(texts({}), []); });
test("numbers are cleaned only when they are plainly one number", () => {
  assert.equal(readWholeNumber("$64,500"), "64500");
  assert.equal(readWholeNumber("71,204 miles"), "71204");
  assert.equal(readWholeNumber("5000.00"), "5000");
  for (const bad of ["Call", "6,45,00", "84.500", "84.000", "50k", "-5", "", "12 34"]) assert.equal(readWholeNumber(bad), undefined, bad);
});
test("dates", () => {
  assert.equal(readDate("2026-11-09"), "11/09/2026");
  assert.equal(readDate("2/29/2024"), "02/29/2024");
  for (const bad of ["11/31/2026", "2/29/2026", "13/01/2026", "Nov 9"]) assert.equal(readDate(bad), undefined, bad);
});
test("VIN check digit matches published worked examples", () => {
  assert.equal(vinCheckDigit("11111111111111111"), "1");
  assert.equal(vinCheckDigit("1M8GDM9AXKP042788"), "X");
});
test("VIN rules depend on the year", () => {
  assert.deepEqual(texts({ vin: "9110610482", year: "1971" }), []);
  assert.match(texts({ vin: "9110610482", year: "1995" })[0]!, /^fix: A 1995 car needs a 17 character VIN, and this has 10/);
  assert.match(texts({ vin: "1111111O111111111" })[0]!, /^fix: VINs never contain O/);
  assert.match(texts({ vin: "11111111211111111" })[0]!, /^look: .*check digit/, "a likely typo is a warning, not a block");
});
test("photos: five different full links", () => {
  assert.match(texts({ images: photos.split("|").slice(0, 4).join() })[0]!, /4 different photos, and 5/);
  assert.match(texts({ images: Array(5).fill("https://d.example/1.jpg").join() })[0]!, /1 different photos/);
  assert.match(texts({ images: photos.replace("https://d.example/3.jpg", "3.jpg") })[0]!, /1 of 5 photo links/);
});
test("links must be web links", () => { for (const url of ["www.d.example", "javascript:alert(1)"]) assert.match(texts({ url })[0]!, /full link/); });
test("a repeated ID blocks the later car and names the earlier line", () => {
  const r = check({}, {});
  assert.deepEqual(r.cars.map((c) => c.ready), [true, false]);
  assert.match(r.cars[1]!.problems.find((p) => p.field === "uid")!.text, /line 2/);
});
test("empty needed values block, and a missing column blocks every car", () => {
  assert.match(texts({ description: "" })[0]!, /Description is empty/);
  const r = checkFeed(readTable("uid,vin\n1,2"), { columns: { uid: "uid", vin: "vin" }, fixed: {} });
  assert.equal(r.ready, 0);
  assert.ok(r.missing.includes("ask_price") && r.missing.includes("year") && r.missing.includes("city"));
});
test("the cleaned value is what gets used", () => assert.equal(check({ ask_price: "$5,000" }).cars[0]!.values.ask_price, "5000"));
