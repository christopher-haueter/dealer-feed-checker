// Compares a new file with the last approved one, before anything is imported.
// Names alone can't show that a column was renamed, so it compares the values for the same cars.
import type { Table } from "./csv.ts";
import { columnFor } from "./fields.ts";
import type { Field, Match } from "./fields.ts";
import { fieldFromName, simplify } from "./match.ts";
import { readWholeNumber } from "./check.ts";

export type Change =
  | { kind: "renamed"; field: Field; from: string; to: string; same: number; shared: number }
  | { kind: "gone"; field: Field; from: string }
  | { kind: "contents"; field: Field; from: string; same: number; shared: number; unit?: "km" | "mi" }
  | { kind: "new"; to: string };

export interface Comparison { changes: Change[]; stop: boolean; suggested: Match }

const KM_PER_MILE = 1.609344;
const MIN_SHARED = 3;

const plain = (v: string): string => readWholeNumber(v) ?? simplify(v);

const overlap = (a: Table, ha: string, b: Table, hb: string): number => {
  const old = new Set(a.rows.map((r) => plain(r.cells[ha] ?? "")).filter(Boolean));
  return b.rows.filter((r) => old.has(plain(r.cells[hb] ?? ""))).length;
};

/** Pairs up the rows for cars that are in both files, using the listing ID. */
function sharedCars(before: Table, after: Table, oldId: string): [Record<string, string>, Record<string, string>][] {
  const newId = after.headers.includes(oldId)
    ? oldId
    : after.headers.map((h) => [h, overlap(before, oldId, after, h)] as const).sort((x, y) => y[1] - x[1])[0]?.[0];
  if (!newId) return [];
  const old = onlyOnce(before, oldId);
  return [...onlyOnce(after, newId)].flatMap(([id, cells]) => { const o = old.get(id); return o ? [[o, cells]] : []; });
}

/** Leaves out an ID used by two cars, because it can't say which car is which. */
function onlyOnce(table: Table, header: string): Map<string, Record<string, string>> {
  const seen = new Map<string, Record<string, string>[]>();
  for (const { cells } of table.rows) {
    const id = plain(cells[header] ?? "");
    if (id) seen.set(id, [...(seen.get(id) ?? []), cells]);
  }
  return new Map([...seen].flatMap(([id, rows]) => (rows.length === 1 && rows[0] ? [[id, rows[0]] as const] : [])));
}

function unitShift(pairs: [string, string][]): "km" | "mi" | undefined {
  const ratios = pairs
    .map(([o, n]) => Number(readWholeNumber(n)) / Number(readWholeNumber(o)))
    .filter((r) => Number.isFinite(r) && r > 0)
    .sort((a, b) => a - b);
  const middle = ratios[Math.floor(ratios.length / 2)];
  if (middle === undefined || ratios.length < MIN_SHARED) return undefined;
  if (Math.abs(middle / KM_PER_MILE - 1) < 0.02) return "km";
  if (Math.abs(middle * KM_PER_MILE - 1) < 0.02) return "mi";
  return undefined;
}

export function compareFiles(before: Table, approved: Match, after: Table): Comparison {
  const changes: Change[] = [];
  const suggested: Match = { columns: Object.fromEntries(after.headers.map((h) => [h, null])), fixed: { ...approved.fixed } };
  const oldId = columnFor(approved, "uid");
  const shared = oldId ? sharedCars(before, after, oldId) : [];
  const agree = (from: string, to: string): number => shared.filter(([o, n]) => plain(o[from] ?? "") === plain(n[to] ?? "") && o[from]).length;
  const free = new Set(after.headers.filter((h) => !before.headers.includes(h)));
  const mapped = Object.entries(approved.columns).filter((e): e is [string, Field] => e[1] !== null);

  for (const [from, field] of mapped) {
    if (!after.headers.includes(from)) continue;
    suggested.columns[from] = field;
    const filled = shared.filter(([o]) => o[from]).length;
    const same = agree(from, from);
    // Half is a guard against ordinary edits: a dealer may reprice several cars overnight, rarely most of them.
    if (filled >= MIN_SHARED && same / filled < 0.5) {
      const change: Change = { kind: "contents", field, from, same, shared: filled };
      if (field === "odometer" && approved.fixed.odometer_type) {
        const unit = unitShift(shared.map(([o, n]) => [o[from] ?? "", n[from] ?? ""]));
        if (unit && unit !== approved.fixed.odometer_type) { change.unit = unit; suggested.fixed.odometer_type = unit; }
      }
      changes.push(change);
    }
  }

  for (const [from, field] of mapped) {
    if (after.headers.includes(from)) continue;
    const filled = shared.filter(([o]) => o[from]).length;
    const best = [...free]
      .map((to) => ({ to, same: agree(from, to), named: fieldFromName(to) === field ? 1 : 0 }))
      .sort((a, b) => b.same - a.same || b.named - a.named)[0];
    const byValues = best && filled >= MIN_SHARED && best.same / filled >= 0.6;
    const byName = [...free].find((to) => fieldFromName(to) === field);
    const to = byValues ? best.to : byName;
    if (to) {
      free.delete(to);
      suggested.columns[to] = field;
      changes.push({ kind: "renamed", field, from, to, same: agree(from, to), shared: filled });
    } else changes.push({ kind: "gone", field, from });
  }
  for (const to of free) changes.push({ kind: "new", to });

  // A brand new column can wait. A lost, renamed or altered one can't, because cars would import wrongly.
  return { changes, stop: changes.some((c) => c.kind !== "new"), suggested };
}
