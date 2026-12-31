// Checks every car against the listing rules. "Cleaned" is a safe rewrite; "fix" needs the dealer.
import type { Table } from "./csv.ts";
import { FIELDS, FIELD_IDS, columnFor, missingFields } from "./fields.ts";
import type { Field, Match } from "./fields.ts";

export type Kind = "fix" | "cleaned" | "look";
export interface Problem { line: number; field: Field; kind: Kind; text: string; was: string; now?: string }
export interface Car { line: number; values: Partial<Record<Field, string>>; problems: Problem[]; ready: boolean }
export interface Result { cars: Car[]; missing: Field[]; ready: number }

export const MIN_PHOTOS = 5;

export const splitPhotos = (value: string): string[] => value.split(/[,;|\s]+/).filter(Boolean);

export function isWebLink(value: string): boolean {
  try { return /^https?:$/.test(new URL(value).protocol); } catch { return false; }
}

/** "$64,500" to "64500". Returns undefined for anything that is not plainly one whole number. */
export function readWholeNumber(value: string): string | undefined {
  const bare = value.trim().replace(/^[$€£]\s*/, "").replace(/\s*(miles?|mi|kms?)$/i, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.0{1,2})?$/.test(bare)) return undefined;
  return String(Number(bare.replaceAll(",", "")));
}

/** To MM/DD/YYYY, the form the CSV rules ask for. Rejects dates that don't exist, such as November 31. */
export function readDate(value: string): string | undefined {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : [];
  if (!y || !m || !d) return undefined;
  const date = new Date(Date.UTC(+y, +m - 1, +d));
  if (date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return undefined;
  return `${m.padStart(2, "0")}/${d.padStart(2, "0")}/${y}`;
}

const VIN_VALUES: Record<string, number> = Object.fromEntries([
  ...[..."0123456789"].map((c, i) => [c, i]),
  ...[..."ABCDEFGH"].map((c, i) => [c, i + 1]),
  ...[..."JKLMN"].map((c, i) => [c, i + 1]),
  ["P", 7], ["R", 9],
  ...[..."STUVWXYZ"].map((c, i) => [c, i + 2]),
]);
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** The ninth character of a North American VIN is a checksum of the others. */
export function vinCheckDigit(vin: string): string {
  const sum = [...vin].reduce((total, c, i) => total + (VIN_VALUES[c] ?? 0) * (VIN_WEIGHTS[i] ?? 0), 0);
  return sum % 11 === 10 ? "X" : String(sum % 11);
}

type Verdict = { kind: Kind; text: string; now?: string } | undefined;

function checkVin(value: string, year: number | undefined): Verdict {
  const vin = value.toUpperCase();
  if (year !== undefined && year < 1981) return undefined; // Older cars use a chassis number of any length.
  if (vin.length !== 17) {
    return year === undefined
      ? { kind: "look", text: "Not 17 characters. That's fine only for a car built before 1981, and the year is missing" }
      : { kind: "fix", text: `A ${year} car needs a 17 character VIN, and this has ${vin.length}` };
  }
  const bad = [...new Set([...vin].filter((c) => !(c in VIN_VALUES)))];
  if (bad.length) return { kind: "fix", text: `VINs never contain ${bad.join(" or ")}. Often a zero or a one typed as a letter` };
  if (/^[1-5]/.test(vin) && vinCheckDigit(vin) !== vin[8]) return { kind: "look", text: "The VIN's check digit doesn't add up, so one character may be wrong" };
  return vin === value ? undefined : { kind: "cleaned", text: "Capital letters", now: vin };
}

function checkValue(field: Field, value: string, year: number | undefined): Verdict {
  switch (field) {
    case "vin": return checkVin(value, year);
    case "odometer":
    case "ask_price": {
      const now = readWholeNumber(value);
      if (now === undefined) return { kind: "fix", text: field === "ask_price" ? "The price must be a number" : "The odometer must be a number" };
      if (field === "ask_price" && now === "0") return { kind: "fix", text: "A price of zero would show the car as free" };
      return now === value ? undefined : { kind: "cleaned", text: "Digits only", now };
    }
    case "year": return /^(18|19|20)\d\d$/.test(value) ? undefined : { kind: "fix", text: "The year must have four digits" };
    case "in_stock_date":
    case "sold_date": {
      const now = readDate(value);
      if (!now) return { kind: "fix", text: "Not a real date, or not in a form this can read safely" };
      return now === value ? undefined : { kind: "cleaned", text: "Date written as month/day/year", now };
    }
    case "url": return isWebLink(value) ? undefined : { kind: "fix", text: "Needs a full link, starting with https://" };
    case "images": {
      const photos = splitPhotos(value);
      const broken = photos.filter((p) => !isWebLink(p)).length;
      if (broken) return { kind: "fix", text: `${broken} of ${photos.length} photo links aren't full links` };
      if (new Set(photos).size < MIN_PHOTOS) return { kind: "fix", text: `${new Set(photos).size} different photos, and ${MIN_PHOTOS} are needed` };
      const now = photos.join(",");
      return now === value ? undefined : { kind: "cleaned", text: "Photo links separated by commas", now };
    }
    case "odometer_type": {
      const now = /^mi(les?)?$/i.test(value) ? "mi" : /^(kms?|kilomet(er|re)s?)$/i.test(value) ? "km" : undefined;
      if (!now) return { kind: "fix", text: "The unit must be mi or km" };
      return now === value ? undefined : { kind: "cleaned", text: "Unit written the short way", now };
    }
    case "country":
    case "currency": {
      const size = field === "country" ? 2 : 3;
      if (!new RegExp(`^[a-z]{${size}}$`, "i").test(value)) return { kind: "fix", text: `Needs the ${size} letter code` };
      const now = value.toUpperCase();
      return now === value ? undefined : { kind: "cleaned", text: "Capital letters", now };
    }
    default: return undefined;
  }
}

export function checkFeed(table: Table, match: Match): Result {
  const missing = missingFields(match);
  const hasTitle = columnFor(match, "title") !== undefined;
  const hasLocation = columnFor(match, "location") !== undefined;
  const needed = new Set<Field>([
    "uid", "vin", "odometer", "odometer_type", "description", "url", "images", "ask_price", "currency",
    ...(hasTitle ? (["title"] as Field[]) : (["year", "make", "model"] as Field[])),
    ...(hasLocation ? (["location"] as Field[]) : (["city", "state", "zipcode", "country"] as Field[])),
  ]);
  const used = FIELD_IDS.flatMap((field) => {
    const header = columnFor(match, field);
    return header !== undefined || match.fixed[field] ? [{ field, header }] : [];
  });

  const firstLine = new Map<string, number>();
  const cars = table.rows.map((row): Car => {
    const problems: Problem[] = [];
    const values: Car["values"] = {};
    const raw = (f: Field): string => { const h = columnFor(match, f); return h === undefined ? (match.fixed[f] ?? "") : (row.cells[h] ?? ""); };
    const yearText = raw("year") || (/\b(19|20)\d\d\b/.exec(raw("title"))?.[0] ?? "");
    const year = /^\d{4}$/.test(yearText) ? Number(yearText) : undefined;

    for (const { field } of used) {
      const was = raw(field);
      if (!was) {
        if (needed.has(field)) problems.push({ line: row.line, field, kind: "fix", text: `${FIELDS[field]} is empty`, was });
        continue;
      }
      const verdict = checkValue(field, was, year);
      if (verdict) problems.push({ line: row.line, field, was, ...verdict });
      values[field] = verdict?.now ?? was;
    }
    const uid = values.uid;
    if (uid) {
      const earlier = firstLine.get(uid);
      if (earlier === undefined) firstLine.set(uid, row.line);
      else problems.push({ line: row.line, field: "uid", kind: "fix", was: uid, text: `Same ID as line ${earlier}, so one car would replace the other` });
    }
    return { line: row.line, values, problems, ready: missing.length === 0 && problems.every((p) => p.kind !== "fix") };
  });
  return { cars, missing, ready: cars.filter((c) => c.ready).length };
}
