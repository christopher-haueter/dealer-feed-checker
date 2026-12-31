import day1 from "../../samples/day-1.csv";
import day2 from "../../samples/day-2.csv";
import day3 from "../../samples/day-3.csv";
import { start } from "./app.ts";

start([
  { id: "day-1", name: "Day 1", hint: "A new dealer's first file", text: day1 },
  { id: "day-2", name: "Day 2", hint: "Four columns have new names", text: day2 },
  { id: "day-3", name: "Day 3", hint: "Same names, but one column changed", text: day3 },
]);
