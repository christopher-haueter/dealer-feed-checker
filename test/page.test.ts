import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";
import { buildPage } from "../scripts/build.ts";

const html = buildPage();
function openPage() {
  const errors: unknown[] = [];
  const virtualConsole = new VirtualConsole().on("jsdomError", (e: Error) => { if (!/stylesheet|css/i.test(e.message)) errors.push(e); });
  const { window } = new JSDOM(html, { runScripts: "dangerously", virtualConsole });
  const $ = (s: string) => window.document.querySelector(s) as HTMLElement & { value: string; disabled: boolean };
  return { window, $, errors, text: (s: string) => $(s).textContent ?? "", click: (s: string) => $(s).click(), count: (s: string) => window.document.querySelectorAll(s).length };
}
async function load(p: ReturnType<typeof openPage>, name: string, content: string) {
  Object.defineProperty(p.$("#file"), "files", { configurable: true, value: [{ name, size: content.length, text: async () => content }] });
  p.$("#file").dispatchEvent(new p.window.Event("change"));
  await new Promise((r) => setTimeout(r, 10));
}

test("opens on day 1, waiting for approval, with the problems showing", () => {
  const p = openPage();
  assert.deepEqual(p.errors, []);
  assert.match(p.text("#message"), /Check this match.*5 of 12 cars pass/s);
  assert.equal(p.count("#problems li"), 7);
  assert.equal(p.count("#live li"), 0);
  assert.match(p.text("#notice"), /made up.*AI coding agents/s);
});
test("approve, then undo", () => {
  const p = openPage();
  p.click("#approve");
  assert.match(p.text("#message"), /5 cars went live/);
  assert.equal(p.count("#live li"), 5);
  p.click("#undo");
  assert.equal(p.count("#live li"), 0);
  assert.equal(p.$("#undo").hidden, true);
});
test("day 2 stops the import; keeping it stopped leaves the old cars live", () => {
  const p = openPage();
  p.click("#pick-day-2");
  assert.match(p.text("#message"), /Import stopped: 4 columns changed/);
  assert.match(p.text("#changes"), /Retail is now Internet Special/);
  assert.equal(p.count("#live li"), 5);
  p.click("#reject");
  assert.match(p.text("#message"), /The 5 cars from the last approved file stay live/);
  p.click("#undo");
  p.click("#approve");
  assert.equal(p.count("#live li"), 10);
});
test("day 3 opened first still catches the kilometers", () => {
  const p = openPage();
  p.click("#pick-day-3");
  assert.match(p.text("#changes"), /Miles seems to hold kilometers/);
  assert.equal(p.$("#fixed-odometer_type").value, "km");
});
test("changing a field in the table updates the check", () => {
  const p = openPage();
  const select = p.$("#field-6"); // Retail
  select.value = "";
  select.dispatchEvent(new p.window.Event("change"));
  assert.match(p.text("#message"), /Still needed: asking price/);
  assert.equal(p.$("#approve").disabled, true);
});
test("text in a visitor's file is shown as text, and never runs", async () => {
  const p = openPage();
  await load(p, "x.csv", 'uid,"<img src=x onerror=boom()>"\n<script>boom()</script>,"<b>hi</b>"');
  assert.equal(p.count("#sheet img, #sheet script, #sheet tbody b"), 0);
  assert.match(p.text("#sheet"), /<b>hi<\/b>/);
  assert.equal(p.count("#live li"), 0, "a new dealer starts with nothing approved");
});
test("an unreadable file gives a reason and leaves the page as it was", async () => {
  const p = openPage();
  await load(p, "x.csv", "");
  assert.match(p.text("#file-error"), /empty/);
  assert.match(p.text("#message"), /Check this match/);
});
