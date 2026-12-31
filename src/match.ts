// Suggests which column holds which field. A person approves or changes every suggestion.
import type { Table } from "./csv.ts";
import { FIELD_IDS, columnFor } from "./fields.ts";
import type { Field, Match } from "./fields.ts";
import { PREPARED } from "./prepared.ts";

export type Source = "name" | "contents" | "claude" | "values";
export interface Reason { source: Source; text: string }
export interface Suggestion { match: Match; reasons: Record<string, Reason>; fixedReasons: Partial<Record<Field, string>> }

/** Other names dealers use. Plain rules, not AI. */
const ALIASES: Partial<Record<Field, string[]>> = {
  uid: ["id", "stocknumber", "stock", "stockno", "listingid", "vehicleid"],
  lot_id: ["lot", "lotnumber"],
  vin: ["vinchassis", "chassis", "chassisnumber", "vinnumber", "serial"],
  title: ["listingtitle", "headline", "vehicle"],
  year: ["yr", "modelyear"],
  make: ["manufacturer", "brand"],
  model: ["modelname"],
  body_style: ["body", "bodytype"],
  odometer: ["miles", "mileage", "kilometers", "km", "odo"],
  odometer_type: ["odometerunit", "milesorkm"],
  exterior_color: ["color", "extcolor", "exteriorcolour", "colour"],
  interior_color: ["intcolor", "interior"],
  transmission_type: ["transmission", "trans", "gearbox"],
  description: ["comments", "details", "notes"],
  url: ["link", "listingurl", "webpage", "website"],
  location: ["citystate", "cityandstate"],
  zipcode: ["zip", "postalcode", "postcode"],
  images: ["photos", "pics", "pictures", "imageurls", "imagelinks"],
  in_stock_date: ["datein", "stockdate", "dateadded"],
  sold_date: ["datesold"],
  ask_price: ["price", "askingprice", "listprice"],
  currency: ["currencycode"],
};

export const simplify = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function fieldFromName(header: string): Field | undefined {
  const name = simplify(header);
  return FIELD_IDS.find((f) => simplify(f) === name || ALIASES[f]?.includes(name));
}

/** Only fields whose contents have a shape of their own. Guessing "make" from words would be a coin toss. */
const SHAPES: [Field, RegExp, string][] = [
  ["vin", /^[A-HJ-NPR-Z0-9]{17}$/i, "most values are 17 characters, like a VIN"],
  ["images", /^https?:\/\/\S+[,;| ]\s*https?:\/\//i, "most values are lists of links"],
  ["url", /^https?:\/\/\S+$/i, "most values are single links"],
  ["year", /^(19|20)\d\d$/, "most values are years"],
];

export function fieldFromContents(table: Table, header: string): { field: Field; why: string } | undefined {
  const values = table.rows.map((r) => r.cells[header] ?? "").filter(Boolean);
  if (values.length < 3) return undefined;
  for (const [field, shape, why] of SHAPES) {
    if (values.filter((v) => shape.test(v)).length / values.length >= 0.6) return { field, why };
  }
  return undefined;
}

export function suggestMatch(table: Table): Suggestion {
  const match: Match = { columns: Object.fromEntries(table.headers.map((h) => [h, null])), fixed: {} };
  const reasons: Record<string, Reason> = {};
  const take = (header: string, field: Field, reason: Reason): void => {
    if (match.columns[header] !== null || columnFor(match, field)) return;
    match.columns[header] = field;
    reasons[header] = reason;
  };

  // Strongest evidence first, so a weaker guess can't take a field that a clear name should get.
  for (const h of table.headers) {
    const field = fieldFromName(h);
    if (field) take(h, field, { source: "name", text: "Known column name" });
  }
  for (const h of table.headers) {
    const prepared = PREPARED[h];
    if (prepared) take(h, prepared.field, { source: "claude", text: prepared.why });
  }
  for (const h of table.headers) {
    const found = fieldFromContents(table, h);
    if (found) take(h, found.field, { source: "contents", text: `Guessed because ${found.why}` });
  }

  const fixedReasons: Suggestion["fixedReasons"] = {};
  const odometer = columnFor(match, "odometer");
  if (odometer && !columnFor(match, "odometer_type")) {
    const unit = /^(km|kilomet)/i.test(odometer) ? "km" : /^mile|^mi$/i.test(odometer) ? "mi" : undefined;
    if (unit) { match.fixed.odometer_type = unit; fixedReasons.odometer_type = `The column is called "${odometer}"`; }
  }
  const price = columnFor(match, "ask_price");
  if (price && !columnFor(match, "currency") && table.rows.some((r) => r.cells[price]?.includes("$"))) {
    match.fixed.currency = "USD";
    fixedReasons.currency = "Prices use $. Check this one, because Canada uses it too";
  }
  return { match, reasons, fixedReasons };
}
