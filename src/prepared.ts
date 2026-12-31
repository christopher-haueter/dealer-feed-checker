// Written by Claude in advance for the sample files' odd column names. The page makes no live AI calls.
import type { Field } from "./fields.ts";

export const PREPARED: Record<string, { field: Field; why: string }> = {
  Retail: { field: "ask_price", why: "Dollar amounts that fit whole cars, so this is the asking price" },
  Blurb: { field: "description", why: "Full sentences about each car, so this is the description" },
  Ext: { field: "exterior_color", why: "Paint names, so this is short for exterior color" },
};
