// The target fields. Names and rules follow a public car listing specification for daily CSV files.
export const FIELDS = {
  uid: "Unique listing ID",
  lot_id: "Stock number",
  vin: "VIN or chassis number",
  title: "Full title",
  year: "Year",
  make: "Make",
  model: "Model",
  trim: "Trim",
  body_style: "Body style",
  odometer: "Odometer",
  odometer_type: "Odometer unit",
  exterior_color: "Exterior color",
  interior_color: "Interior color",
  engine: "Engine",
  transmission_type: "Transmission",
  description: "Description",
  url: "Listing link",
  location: "Location",
  city: "City",
  state: "State",
  zipcode: "ZIP code",
  country: "Country",
  images: "Photos",
  in_stock_date: "Date in stock",
  sold_date: "Date sold",
  ask_price: "Asking price",
  currency: "Currency",
} as const;

export type Field = keyof typeof FIELDS;
export const FIELD_IDS = Object.keys(FIELDS) as Field[];

/** Always needed. The title and location groups are checked separately because either form will do. */
export const REQUIRED: Field[] = ["uid", "vin", "odometer", "odometer_type", "description", "url", "images", "ask_price", "currency"];

/** Fields where one answer can hold for the whole file, such as a dealer who always lists in US dollars. */
export const FIXED_CHOICES: Partial<Record<Field, string[]>> = {
  odometer_type: ["mi", "km"],
  currency: ["USD", "CAD", "EUR", "GBP"],
  country: ["US", "CA", "GB", "DE"],
};

/** Which file column holds which field, plus the fields that get one value for every car. */
export interface Match {
  columns: Record<string, Field | null>;
  fixed: Partial<Record<Field, string>>;
}

export function columnFor(match: Match, field: Field): string | undefined {
  return Object.keys(match.columns).find((h) => match.columns[h] === field);
}

export function missingFields(match: Match): Field[] {
  const has = (f: Field): boolean => columnFor(match, f) !== undefined || Boolean(match.fixed[f]);
  const missing = REQUIRED.filter((f) => !has(f));
  if (!has("title")) missing.push(...(["year", "make", "model"] as Field[]).filter((f) => !has(f)));
  if (!has("location")) missing.push(...(["city", "state", "zipcode", "country"] as Field[]).filter((f) => !has(f)));
  return missing;
}
