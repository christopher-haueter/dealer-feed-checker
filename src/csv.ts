// Reads delimited text into rows. Keeps line numbers so a problem can point at the dealer's own file.
export interface Row { line: number; cells: Record<string, string> }
export interface Table { headers: string[]; rows: Row[]; notes: string[] }

export const MAX_ROWS = 5000;

function findDelimiter(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (d: string): number => first.split(d).length;
  return [",", ";", "\t", "|"].reduce((best, d) => (count(d) > count(best) ? d : best), ",");
}

export function readTable(input: string): Table {
  const text = input.replace(/^\uFEFF/, "");
  if (!text.trim()) throw new Error("This file is empty.");
  const delimiter = findDelimiter(text);
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;

  const endRecord = (): void => {
    cells.push(cell);
    cell = "";
    if (cells.some((c) => c.trim() !== "")) records.push({ line: start, cells });
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else { if (c === "\n") line++; cell += c; }
    } else if (c === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (c === delimiter) { cells.push(cell); cell = ""; }
    else if (c === "\n") { endRecord(); line++; start = line; }
    else if (c !== "\r") cell += c;
  }
  if (quoted) throw new Error(`A quote mark opened on line ${start} never closes, so the rest of the file can't be read safely.`);
  endRecord();

  const head = records.shift();
  if (!head || head.cells.length < 2) throw new Error("No column names found. The first line should name at least two columns.");
  if (records.length > MAX_ROWS) throw new Error(`This sample reads up to ${MAX_ROWS} cars, and the file has ${records.length}.`);

  // Two columns with one name would overwrite each other, so the second gets a number.
  const headers: string[] = [];
  head.cells.forEach((raw, i) => {
    const name = raw.trim() || `Column ${i + 1}`;
    let unique = name;
    for (let n = 2; headers.includes(unique); n++) unique = `${name} (${n})`;
    headers.push(unique);
  });

  const notes: string[] = [];
  const rows = records.map(({ line: at, cells: values }) => {
    if (values.length !== headers.length) {
      notes.push(`Line ${at} has ${values.length} values for ${headers.length} columns, so its values may be in the wrong place.`);
    }
    return { line: at, cells: Object.fromEntries(headers.map((h, i) => [h, (values[i] ?? "").trim()])) };
  });
  return { headers, rows, notes };
}

export function writeTable(headers: string[], rows: Record<string, string>[]): string {
  const quote = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))].map((r) => r.map(quote).join(",")).join("\n") + "\n";
}
