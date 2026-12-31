// Holds what has been approved. A file with an unapproved match never reaches the import.
import type { Table } from "./csv.ts";
import type { Match } from "./fields.ts";
import { checkFeed } from "./check.ts";
import type { Car } from "./check.ts";
import { compareFiles } from "./changes.ts";
import type { Comparison } from "./changes.ts";
import { suggestMatch } from "./match.ts";
import type { Suggestion } from "./match.ts";

export interface FeedFile { name: string; table: Table }
export type Status = "waiting" | "imported" | "rejected";
export interface Feed {
  file?: FeedFile;
  draft?: Match;
  status: Status;
  suggestion?: Suggestion;
  comparison?: Comparison;
  approved?: { file: FeedFile; match: Match };
  live: Car[];
  automatic: boolean;
}

export const emptyFeed = (): Feed => ({ status: "waiting", live: [], automatic: false });

const copy = (m: Match): Match => ({ columns: { ...m.columns }, fixed: { ...m.fixed } });

export function openFile(feed: Feed, file: FeedFile): Feed {
  const { approved, live } = feed;
  const base: Feed = { file, status: "waiting", live, automatic: false, ...(approved && { approved }) };
  if (!approved) {
    const suggestion = suggestMatch(file.table);
    return { ...base, suggestion, draft: copy(suggestion.match) };
  }
  const comparison = compareFiles(approved.file.table, approved.match, file.table);
  const next: Feed = { ...base, comparison, draft: copy(comparison.suggested) };
  return comparison.stop ? next : { ...approve(next), automatic: true };
}

export function approve(feed: Feed): Feed {
  if (!feed.file || !feed.draft) return feed;
  const result = checkFeed(feed.file.table, feed.draft);
  if (result.missing.length) return feed; // Required fields have no source yet, so there is nothing safe to import.
  return { ...feed, status: "imported", approved: { file: feed.file, match: copy(feed.draft) }, live: result.cars.filter((c) => c.ready) };
}

export const reject = (feed: Feed): Feed => ({ ...feed, status: "rejected" });

export function changeColumn(feed: Feed, header: string, field: Match["columns"][string]): Feed {
  if (!feed.draft) return feed;
  const draft = copy(feed.draft);
  // One field, one column: choosing it here takes it from wherever it was.
  if (field) for (const h of Object.keys(draft.columns)) if (draft.columns[h] === field) draft.columns[h] = null;
  draft.columns[header] = field;
  return { ...feed, draft, status: "waiting", automatic: false };
}

export function changeFixed(feed: Feed, field: keyof Match["fixed"], value: string): Feed {
  if (!feed.draft) return feed;
  const draft = copy(feed.draft);
  if (value) draft.fixed[field] = value; else delete draft.fixed[field];
  return { ...feed, draft, status: "waiting", automatic: false };
}
