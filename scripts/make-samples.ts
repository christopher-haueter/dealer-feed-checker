// Writes the three made-up dealer files. Every car, number, link and ID here is invented.
import { mkdirSync, writeFileSync } from "node:fs";
import { writeTable } from "../src/csv.ts";
import { vinCheckDigit } from "../src/check.ts";

/** Fills in the check digit so an invented VIN passes the arithmetic. It belongs to no known car. */
const vin = (start: string, end: string): string => `${start}${vinCheckDigit(`${start}0${end}`)}${end}`;
const photos = (id: string, n: number): string => Array.from({ length: n }, (_, i) => `https://dealer.example/photos/${id}-${i + 1}.jpg`).join("|");

type CarRow = [id: string, vin: string, yr: string, make: string, model: string, miles: string, price: string, color: string, trans: string, place: string, blurb: string, pics: number, date: string];

const cars: CarRow[] = [
  ["H1042", "9110610482", "1971", "Porsche", "911 T Coupe", "71,204", "$84,500", "Signal Orange", "Manual", "Austin, TX 78701", "Older repaint in the original color, with service records from 1988 on.", 8, "11/03/2026"],
  ["H1043", "124379N618204", "1969", "Chevrolet", "Camaro SS", "58,910", "$72,900", "Hugger Orange", "Manual", "Austin, TX 78701", "Rebuilt engine with 2,100 miles on it. Front disc brakes.", 9, "11/05/2026"],
  ["H1044", vin("WP0AB299", "SS340112"), "1995", "Porsche", "911 Carrera", "64,377", "$98,000", "Guards Red", "Manual", "Austin, TX 78701", "Two owners. Air conditioning works, and the clutch was replaced in 2024.", 12, "2026-11-09"],
  ["H1045", "", "1966", "Ford", "Mustang Convertible", "42,118", "$46,500", "Candyapple Red", "Automatic", "Austin, TX 78701", "New top in 2023. Drives well at highway speed.", 7, "11/10/2026"],
  ["H1046", vin("1G1YY22P", "R5108841").replace("08", "O8"), "1994", "Chevrolet", "Corvette", "38,260", "$21,900", "Torch Red", "Automatic", "Austin, TX 78701", "Low miles, with both roof panels and the original books.", 6, "11/12/2026"],
  ["H1047", "GHN5UB283915G", "1972", "MG", "MGB Roadster", "81,450", "$17,400", "Teal Blue", "Manual", "Austin, TX 78701", "A friendly weekend car. New carburetors and hoses.", 3, "11/16/2026"],
  ["H1048", "3J57H9M114502", "1969", "Oldsmobile", "442", "TMU", "$58,000", "Nugget Gold", "Automatic", "Austin, TX 78701", "Matching numbers engine. The odometer was replaced, so the miles are unknown.", 8, "11/17/2026"],
  ["H1049", "11304410118274", "1964", "Mercedes-Benz", "230 SL", "93,002", "Call", "Ivory", "Automatic", "Austin, TX 78701", "Both tops. Interior redone in dark red leather.", 10, "11/18/2026"],
  ["H1043", "J17YB4E104471", "1974", "Datsun", "260Z", "67,515", "$38,250", "Burnt Orange", "Manual", "Austin, TX 78701", "Rust free floors. Five speed conversion done in 2021.", 7, "11/20/2026"],
  ["H1051", vin("JM1NA351", "M1214407"), "1991", "Mazda", "MX-5 Miata", "49,808", "$16,750", "British Racing Green", "Manual", "Austin, TX 78701", "Special edition color with a tan interior. New tires.", 9, "11/23/2026"],
  ["H1052", "F10GLP22816", "1961", "Ford", "F-100 Pickup", "55,390", "$34,900", "Caribbean Turquoise", "Manual", "Austin, TX 78701", "Six cylinder, three on the tree, and a new oak bed.", 6, "11/31/2026"],
  ["H1053", vin("WBAAK130", "L8420951"), "1990", "BMW", "325i Convertible", "88,120", "$24,300", "Alpine White", "Manual", "Austin, TX 78701", "Timing belt done in 2025. Clean dash with no cracks.", 11, "12/01/2026"],
];

const monday = ["Stock #", "VIN/Chassis", "Yr", "Make", "Model", "Miles", "Retail", "Ext", "Trans", "City/State", "Blurb", "Link", "Pics", "Date In"];
const toMonday = (c: CarRow): Record<string, string> => Object.fromEntries(monday.map((h, i) => [h, [
  c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], `https://dealer.example/cars/${c[0].toLowerCase()}`, photos(c[0].toLowerCase(), c[11]), c[12],
][i] ?? ""]));

const first = cars.map(toMonday);

// The next day: the dealer has fixed some cars, sold one and added one. The export tool also renamed four columns.
const fixes: Record<string, Partial<Record<string, string>>> = {
  "1966": { "VIN/Chassis": "6F08C214906" },
  "1994": { "VIN/Chassis": vin("1G1YY22P", "R5108841") },
  "1964": { Retail: "$109,000" },
  "1974": { "Stock #": "H1050", Link: "https://dealer.example/cars/h1050", Pics: photos("h1050", 7) },
  "1961": { "Date In": "11/30/2026" },
  "1990": { Retail: "$22,900" },
};
const added: CarRow = ["H1054", "194677S102936", "1967", "Chevrolet", "Corvette Stingray", "61,733", "$88,000", "Marina Blue", "Manual", "Austin, TX 78701", "Knock off style wheels and a strong 327 engine.", 8, "12/08/2026"];
const second = [...cars.filter((c) => c[0] !== "H1042"), added].map((c) => ({ ...toMonday(c), ...fixes[c[2]] })) as Record<string, string>[];
const renames: Record<string, string> = { "Stock #": "Unit", Retail: "Internet Special", Pics: "Gallery", Blurb: "Web Text" };
const tuesday = [...monday.map((h) => renames[h] ?? h), "Floor Plan"];
const secondRows = second.map((row, i) => ({ ...Object.fromEntries(monday.map((h) => [renames[h] ?? h, row[h] ?? ""])), "Floor Plan": i % 3 === 0 ? "Y" : "N" }) as Record<string, string>);

// The day after: every column name is the same, but the miles column now holds kilometers.
const thirdRows = secondRows.map((r) => {
  const miles = Number((r.Miles ?? "").replaceAll(",", ""));
  return { ...r, Miles: Number.isFinite(miles) && r.Miles ? Math.round(miles * 1.609344).toLocaleString("en-US") : (r.Miles ?? "") };
});

const out = new URL("../samples/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("day-1.csv", out), writeTable(monday, first));
writeFileSync(new URL("day-2.csv", out), writeTable(tuesday, secondRows));
writeFileSync(new URL("day-3.csv", out), writeTable(tuesday, thirdRows));
