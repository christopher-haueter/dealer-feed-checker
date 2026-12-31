// Connects the feed rules to the page. All decisions are made in ../feed.ts; this file only shows them.
import { readTable, writeTable } from "../csv.ts";
import { FIELDS, FIELD_IDS, FIXED_CHOICES, columnFor } from "../fields.ts";
import type { Field } from "../fields.ts";
import { checkFeed } from "../check.ts";
import type { Problem, Result } from "../check.ts";
import type { Change } from "../changes.ts";
import { approve, changeColumn, changeFixed, emptyFeed, openFile, reject } from "../feed.ts";
import type { Feed } from "../feed.ts";
import { el, get } from "./dom.ts";

export interface Sample { id: string; name: string; hint: string; text: string }

const SHOWN_ROWS = 100;
const MAX_BYTES = 5_000_000;
const cars = (n: number): string => `${n} ${n === 1 ? "car" : "cars"}`;

export function start(samples: Sample[]): void {
  let feed: Feed = emptyFeed();
  let history: { feed: Feed; picked: string }[] = [];
  let picked = "";

  const act = (next: Feed, focus = false): void => {
    if (next === feed) return;
    history = [...history, { feed, picked }].slice(-50);
    feed = next;
    show();
    if (focus) get("message").focus();
  };

  function open(id: string, name: string, text: string, from: Feed): void {
    get("copied").textContent = "";
    try {
      const next = openFile(from, { name, table: readTable(text) });
      get("file-error").hidden = true;
      history = feed.file ? [...history, { feed, picked }] : [];
      feed = next;
      picked = id;
      show();
    } catch (error) {
      get("file-error").textContent = error instanceof Error ? error.message : "This file couldn't be read.";
      get("file-error").hidden = false;
    }
  }

  function pick(index: number): void {
    // Each day builds on the one before, so opening day 3 first replays days 1 and 2 as approved.
    let from = emptyFeed();
    for (const earlier of samples.slice(0, index)) from = approve(openFile(from, { name: earlier.name, table: readTable(earlier.text) }));
    const sample = samples[index];
    if (sample) open(sample.id, sample.name, sample.text, from);
  }

  function describe(change: Change): HTMLElement {
    const tag = (t: string): HTMLElement => el("b", {}, t);
    if (change.kind === "renamed") {
      return el("li", {}, tag(change.from), " is now ", tag(change.to), ".", el("small", {}, change.shared
        ? `Same value for ${change.same} of ${change.shared} cars in both files, so it still looks like ${FIELDS[change.field].toLowerCase()}.`
        : "Matched by name only, because the files share too few cars to compare."));
    }
    if (change.kind === "contents") {
      return el("li", {}, tag(change.from), change.unit === "km" ? " seems to hold kilometers now, not miles." : change.unit === "mi" ? " seems to hold miles now, not kilometers." : " kept its name, but its values changed.",
        el("small", {}, `Only ${change.same} of ${change.shared} cars kept the same value${change.unit ? ", and the rest moved by about 1.609 times. The unit below is switched to match" : ". Check it before you approve"}.`));
    }
    if (change.kind === "gone") return el("li", {}, tag(change.from), " is missing.", el("small", {}, `Nothing in this file looks like ${FIELDS[change.field].toLowerCase()}.`));
    return el("li", {}, tag(change.to), " is new and isn't used.", el("small", {}, "Pick a field for it in the table if you need it."));
  }

  function headline(result: Result): [string, string] {
    const total = result.cars.length;
    const ready = `${result.ready} of ${total} cars pass every check.`;
    if (result.missing.length) return ["Some needed fields have no column yet", `Still needed: ${result.missing.map((f) => FIELDS[f].toLowerCase()).join(", ")}. Choose them in the table.`];
    if (feed.status === "rejected") return ["Import stopped", feed.live.length ? `Nothing from this file went in. The ${cars(feed.live.length)} from the last approved file stay live.` : "Nothing from this file went in."];
    if (feed.status === "imported") {
      const rest = total - result.ready;
      return [`${cars(result.ready)} went live`, `${rest ? `${cars(rest)} held back until the dealer fixes them. ` : ""}${feed.automatic ? "The columns matched the last approved file, so no one had to approve it." : "This match is saved for the dealer's next file."}`];
    }
    if (feed.comparison?.stop) {
      const n = feed.comparison.changes.filter((c) => c.kind !== "new").length;
      return [`Import stopped: ${n} ${n === 1 ? "column" : "columns"} changed`, `Nothing has gone in. With the match suggested below, ${ready}`];
    }
    return ["Check this match, then approve it", `It's this dealer's first file. ${ready}`];
  }

  function fieldPicker(header: string, index: number): HTMLElement {
    const select = el("select", { id: `field-${index}`, "aria-label": `Field for the column ${header}` }, el("option", { value: "" }, "Not used"));
    for (const f of FIELD_IDS) select.append(el("option", { value: f }, FIELDS[f]));
    select.value = feed.draft?.columns[header] ?? "";
    select.addEventListener("change", () => {
      act(changeColumn(feed, header, (select.value || null) as Field | null));
      get(`field-${index}`).focus();
    });
    return select;
  }

  function reasonFor(header: string): HTMLElement {
    const change = feed.comparison?.changes.find((c) => "to" in c && c.to === header);
    if (change?.kind === "renamed") return el("small", {}, `Was "${change.from}"`);
    const reason = feed.suggestion?.reasons[header];
    if (!reason || feed.draft?.columns[header] !== feed.suggestion?.match.columns[header]) return el("small", {}, feed.draft?.columns[header] ? "Chosen by you" : "");
    return el("small", reason.source === "claude" ? { class: "claude" } : {}, reason.source === "claude" ? `Suggested by Claude, in advance: ${reason.text}` : reason.text);
  }

  function showSheet(result: Result): void {
    const { table } = feed.file!;
    const match = feed.draft!;
    get("sheet-title").textContent = `The dealer's file, ${cars(table.rows.length)}`;
    get("file-notes").textContent = table.notes.slice(0, 5).join(" ");
    document.querySelector("#sheet thead")!.replaceChildren(el("tr", {}, el("th", { class: "line" }, "Line"),
      ...table.headers.map((h, i) => el("th", match.columns[h] ? {} : { class: "unused" }, el("b", {}, h), fieldPicker(h, i), reasonFor(h)))));

    const body = table.rows.slice(0, SHOWN_ROWS).map((row, i) => {
      const car = result.cars[i]!;
      return el("tr", car.ready ? {} : { class: "held" }, el("td", { class: "line" }, String(row.line)), ...table.headers.map((h) => {
        const field = match.columns[h];
        const found = field ? car.problems.filter((p) => p.field === field) : [];
        const problem = found.find((p) => p.kind === "fix") ?? found[0];
        const value = row.cells[h] ?? "";
        const text = value.length > 44 ? `${value.slice(0, 42)}...` : value;
        const cell = el("td", problem ? { class: problem.kind } : match.columns[h] ? {} : { class: "unused" });
        if (problem?.kind === "cleaned" && problem.now !== undefined && problem.now.length <= 24) cell.append(el("s", {}, text), " ", el("b", {}, problem.now));
        else cell.append(text || (problem ? "Empty" : ""));
        if (problem) cell.append(el("small", {}, problem.text));
        return cell;
      }));
    });
    document.querySelector("#sheet tbody")!.replaceChildren(...body);
    get("more").textContent = table.rows.length > SHOWN_ROWS ? `Showing the first ${SHOWN_ROWS} rows. Every row was checked.` : "";

    get("fixed").replaceChildren(...(Object.keys(FIXED_CHOICES) as Field[]).filter((f) => !columnFor(match, f) && (match.fixed[f] || result.missing.includes(f))).map((f) => {
      const select = el("select", { id: `fixed-${f}` }, el("option", { value: "" }, "Choose"), ...FIXED_CHOICES[f]!.map((v) => el("option", { value: v }, v)));
      select.value = match.fixed[f] ?? "";
      select.addEventListener("change", () => { act(changeFixed(feed, f, select.value)); document.getElementById(`fixed-${f}`)?.focus(); });
      const why = feed.suggestion?.fixedReasons[f];
      return el("label", {}, `${FIELDS[f]}, same for every car`, select, el("small", {}, why ? `${why}.` : ""));
    }));
  }

  const toFix = (result: Result): Problem[] => result.cars.flatMap((c) => c.problems.filter((p) => p.kind !== "cleaned"));
  const carName = (line: number): string => {
    const row = feed.file?.table.rows.find((r) => r.line === line)?.cells ?? {};
    const part = (f: Field): string => { const h = feed.draft && columnFor(feed.draft, f); return h ? (row[h] ?? "") : ""; };
    return part("title") || [part("year"), part("make"), part("model")].filter(Boolean).join(" ") || "This car";
  };

  function show(): void {
    if (!feed.file || !feed.draft) return;
    const result = checkFeed(feed.file.table, feed.draft);
    get("picker").replaceChildren(...samples.map((s, i) => {
      const b = el("button", { type: "button", id: `pick-${s.id}`, "aria-pressed": String(picked === s.id) }, el("b", {}, s.name), el("span", {}, s.hint));
      b.addEventListener("click", () => { pick(i); get(`pick-${s.id}`).focus(); });
      return b;
    }));

    const [title, detail] = headline(result);
    get("message").replaceChildren(el("h2", {}, title), el("p", {}, detail));
    get("verdict").className = feed.status === "imported" ? "done" : feed.comparison?.stop || feed.status === "rejected" ? "stopped" : "";
    const waiting = feed.status === "waiting";
    const approveButton = get<HTMLButtonElement>("approve");
    approveButton.textContent = `Approve and send ${cars(result.ready)}`;
    approveButton.hidden = !waiting;
    approveButton.disabled = result.missing.length > 0;
    get("reject").hidden = !waiting;
    get("undo").hidden = history.length === 0;
    get("changes").replaceChildren(...(feed.comparison?.changes ?? []).map(describe));

    showSheet(result);

    const problems = toFix(result);
    get("problems").replaceChildren(...problems.slice(0, SHOWN_ROWS).map((p) => el("li", {}, el("b", {}, `Line ${p.line}, ${carName(p.line)}`), el("span", {}, `${p.text}.`), ...(p.was && p.was.length < 40 ? [el("small", {}, `The file says "${p.was}"`)] : []))));
    get("no-problems").hidden = problems.length > 0;
    get("copy-list").hidden = problems.length === 0;

    get("live-note").textContent = feed.live.length ? `${cars(feed.live.length)}, from ${feed.approved?.file.name ?? "the last approved file"}.` : "None yet. Cars only get here after you approve a match.";
    get("live").replaceChildren(...feed.live.slice(0, SHOWN_ROWS).map((c) => {
      const v = c.values;
      const price = Number(v.ask_price).toLocaleString("en-US");
      const distance = Number(v.odometer).toLocaleString("en-US");
      return el("li", {}, el("b", {}, v.title ?? [v.year, v.make, v.model].filter(Boolean).join(" ")), el("span", {}, `${price} ${v.currency ?? ""}, ${distance} ${v.odometer_type ?? ""}`));
    }));
    get("copy-csv").hidden = feed.live.length === 0;
  }

  async function copy(text: string, what: string): Promise<void> {
    try { await navigator.clipboard.writeText(text); get("copied").textContent = `${what} copied.`; }
    catch { get("copied").textContent = "This browser didn't allow copying."; }
  }

  get("approve").addEventListener("click", () => act(approve(feed), true));
  get("reject").addEventListener("click", () => act(reject(feed), true));
  get("undo").addEventListener("click", () => {
    const last = history.pop();
    if (last) { ({ feed, picked } = last); show(); get("message").focus(); }
  });
  get("copy-list").addEventListener("click", () => {
    if (!feed.file || !feed.draft) return;
    void copy(toFix(checkFeed(feed.file.table, feed.draft)).map((p) => `Line ${p.line}, ${carName(p.line)}: ${p.text}.`).join("\n"), "The list was");
  });
  get("copy-csv").addEventListener("click", () => {
    const used = FIELD_IDS.filter((f) => feed.live.some((c) => c.values[f]));
    void copy(writeTable(used, feed.live.map((c) => c.values as Record<string, string>)), "The clean file was");
  });
  get<HTMLInputElement>("file").addEventListener("change", async (event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES) { get("file-error").textContent = "This sample reads files up to 5 MB."; get("file-error").hidden = false; return; }
    // Your own file is a new dealer, so it starts with nothing approved.
    open("own", file.name, await file.text(), emptyFeed());
  });

  pick(0);
}
