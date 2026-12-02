/*
 * Convert a chart image: Claude reads it (server route app/api/read-chart), this module turns the reading into a chart.
 * Repeatable by design:
 * - Claude only TRANSCRIBES (text exactly as printed, values, axis facts) into one fixed JSON shape (CONV_PROMPT).
 * - Everything stylistic is done here in code, the same way every time: Title Case, source line,
 *   rounding of measured values, colours, layout.
 * - The reading is validated and normalised before use; problems are listed for the viewer.
 * - The browser saves each image's reading by its SHA-256, so the same image always gives the same chart.
 */
import { clamp, parseNum } from "./format";
import { fresh } from "./templates";
import type { ChartState, ChartType } from "./types";

export const CONV_TYPES: ChartType[] = ["column", "column-stacked", "bar", "bar-stacked", "line", "area", "area-stacked", "pie", "donut", "scatter", "heatmap", "progress-bar", "table"];
export const CONV_VERSION = "v2";

export const CONV_PROMPT = `You are transcribing the attached chart image so software can redraw it exactly. Do not restyle, summarise or correct anything: report what is printed and what is plotted.

Fill this JSON object and reply with ONLY the object (no prose, no code fence):
{
 "chartType": one of ${CONV_TYPES.map((t) => '"' + t + '"').join(", ")},
 "title": text exactly as printed ("" if none),
 "subtitle": text exactly as printed, lines joined with one space ("" if none),
 "source": source or note line exactly as printed ("" if none),
 "xAxisTitle": exactly as printed ("" if none),
 "yAxisTitle": exactly as printed ("" if none),
 "categories": [category labels in order],
 "series": [{"name": legend text exactly as printed, "values": [numbers or null], "style": "solid" | "dotted" | "dashed"}],
 "axisMin": number or null, "axisMax": number or null, "axisStep": gridline interval or null,
 "valuePrefix": "", "valueSuffix": "", "decimals": integer,
 "valuesFromLabels": true or false,
 "acronyms": [words in the title or source that are acronyms or initialisms, as printed],
 "notes": [short sentences]
}

Rules:
- categories: x-axis labels left to right (top to bottom for horizontal bars; slice order for pies). A label printed on two lines is joined with one space ("Q1" over "2024" -> "Q1 2024"). Labels printed without a year stay as printed ("Q2").
- series: in legend order. values has exactly one entry per category, in the same order; null where the series has no point. Numbers in the value axis's units, without symbols: 75% -> 75, $1.2B -> 1.2, 1,250 -> 1250.
- If a value is printed as a data label, use it exactly. Otherwise measure it: find the pixel positions of two labelled gridlines, compute units per pixel, and interpolate the point's centre. Do not round to a gridline unless the point sits on it.
- chartType: grouped vertical bars = "column", horizontal bars = "bar", stacked = "column-stacked" / "bar-stacked".
- valuePrefix / valueSuffix / decimals: as the value-axis labels show them ("%", "$", "M"; decimals = digits after the point on those labels).
- valuesFromLabels: true only if every value was read from a printed label.
- notes: anything estimated, unreadable or ambiguous; [] if nothing.`;

const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "nor", "of", "on", "or", "per", "the", "to", "vs", "vs.", "via", "with"]);
// Only unambiguous acronyms: words like US, ON, LA or IT are also ordinary words, so Claude's per-image "acronyms" list decides those.
const KNOWN_ACRONYMS = new Set(["USA", "U.S.", "U.S", "UK", "EU", "GDP", "CPI", "CEO", "CFO", "COO", "CTO", "AI", "HAC", "OLS", "YUCG", "NYC", "NBA", "NFL", "MLB", "NHL", "ESG", "IPO", "B2B", "B2C", "SAAS", "KPI", "KPIS", "ROI", "EBITDA", "YOY", "QOQ", "FY", "TV", "DC", "NY", "TX", "PEI", "HR", "R&D"]);

/** ALL-CAPS text becomes Title Case (keeping acronyms); mixed-case text is kept exactly as written. */
export function titleCase(text: unknown, acronyms: string[] = []): string {
  const t = String(text || "").trim();
  if (!t) return "";
  const letters = t.replace(/[^A-Za-z]/g, "");
  const allCaps = letters.length > 3 && letters === letters.toUpperCase();
  if (!allCaps) return t;
  const keep = new Set([...KNOWN_ACRONYMS, ...acronyms.map((a) => String(a).toUpperCase())]);
  let first = true;
  return t
    .split(/(\s+|(?<=[-/])|(?=[-/]))/)
    .map((w) => {
      if (!w || /^\s+$/.test(w) || /^[-/]$/.test(w)) return w;
      const core = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.]+$/g, "");
      let out: string;
      if (keep.has(core.toUpperCase()) || /\d/.test(core) || (core.includes(".") && core.length <= 5)) out = w;
      else if (!first && SMALL_WORDS.has(core.toLowerCase())) out = w.toLowerCase();
      else out = w.toLowerCase().replace(/[a-z]/, (c) => c.toUpperCase());
      first = /:$/.test(w);
      return out;
    })
    .join("")
    .replace(/(\b\w+)'S\b/g, "$1's");
}

export function sourceLine(text: unknown, acronyms: string[] = []): string {
  let t = String(text || "").trim();
  if (!t) return "";
  t = t.replace(/^(source|sources|data)\s*:\s*/i, "");
  return "Source: " + titleCase(t, acronyms);
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

export interface CleanSeries { name: string; values: (number | null)[]; dotted: boolean }
export interface CleanReading {
  type: ChartType;
  cats: string[];
  series: CleanSeries[];
  lo: number | null;
  hi: number | null;
  title: string;
  subtitle: string;
  source: string;
  xTitle: string;
  yTitle: string;
  prefix: string;
  suffix: string;
  decimals: number;
  fromLabels: boolean;
  notes: string[];
}

/** Validate and normalise a reading. Never throws on odd input. */
export function normalizeExtraction(x: unknown): { clean: CleanReading | null; issues: string[] } {
  const issues: string[] = [];
  const str = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
  // "59%", "1,250", "$4.2" -> numbers
  const fin = (v: unknown): number | null =>
    typeof v === "string" ? parseNum(v) : v === null || v === undefined || !isFinite(+(v as number)) ? null : +(v as number);
  if (!x || typeof x !== "object" || Array.isArray(x)) return { clean: null, issues: ["The reading was not a chart description."] };
  const r = x as Record<string, unknown>;
  let type = str(r.chartType).toLowerCase() as ChartType;
  if (!CONV_TYPES.includes(type)) { issues.push(`Unknown chart type "${type || "none"}"; drawn as a line chart.`); type = "line"; }
  let cats = Array.isArray(r.categories) ? r.categories.map(str) : [];
  const rawSeries = (Array.isArray(r.series) ? r.series : []).filter((sr) => sr && Array.isArray(sr.values)) as { name?: unknown; values: unknown[]; style?: unknown }[];
  if (!rawSeries.length) return { clean: null, issues: ["No data series were found."] };
  const n = Math.max(cats.length, ...rawSeries.map((sr) => sr.values.length));
  if (cats.length < n) {
    issues.push(`${n - cats.length} category label(s) were missing and were numbered.`);
    cats = Array.from({ length: n }, (_, i) => cats[i] || `Item ${i + 1}`);
  }
  const seen: Record<string, number> = {};
  const series: CleanSeries[] = rawSeries.map((sr, i) => {
    let name = str(sr.name) || `Series ${i + 1}`;
    if (seen[name]) name = `${name} (${++seen[name]})`;
    else seen[name] = 1;
    const values = Array.from({ length: n }, (_, k) => fin(sr.values[k]));
    if (sr.values.length !== n) issues.push(`"${name}" had ${sr.values.length} values for ${n} categories; missing points left empty.`);
    return { name, values, dotted: /dot|dash/i.test(str(sr.style)) };
  });
  let lo = fin(r.axisMin), hi = fin(r.axisMax);
  if (lo !== null && hi !== null && lo >= hi) { issues.push("The axis range read was impossible; the axis is set automatically."); lo = hi = null; }
  const all = series.flatMap((sr) => sr.values).filter((v): v is number => v !== null);
  // Measured (not printed) values are rounded to a fixed precision derived from the axis, so a reading never carries noise digits.
  const fromLabels = r.valuesFromLabels === true;
  let step = fin(r.axisStep);
  if (!(step !== null && step > 0))
    step = lo !== null && hi !== null ? niceStep((hi - lo) / 6) : all.length ? niceStep((Math.max(...all) - Math.min(0, ...all)) / 6 || 1) : 1;
  const prec = fromLabels ? Math.pow(10, -clamp(Math.round(+(r.decimals as number) || 0), 0, 4)) : Math.pow(10, Math.floor(Math.log10(step / 5)));
  const dp = Math.max(0, -Math.round(Math.log10(prec)));
  series.forEach((sr) => { sr.values = sr.values.map((v) => (v === null ? null : +(Math.round(v / prec) * prec).toFixed(dp))); });
  const acr = (Array.isArray(r.acronyms) ? r.acronyms : []).map(str).filter(Boolean);
  const clip = (v: unknown, k: number) => str(v).slice(0, k);
  return {
    issues,
    clean: {
      type, cats, series, lo, hi,
      title: titleCase(clip(r.title, 200), acr), subtitle: clip(r.subtitle, 400), source: sourceLine(clip(r.source, 200), acr),
      xTitle: clip(r.xAxisTitle, 80), yTitle: clip(r.yAxisTitle, 80),
      prefix: clip(r.valuePrefix, 4), suffix: clip(r.valueSuffix, 4),
      decimals: fromLabels ? clamp(Math.round(+(r.decimals as number) || 0), 0, 4) : Math.min(4, dp),
      fromLabels, notes: (Array.isArray(r.notes) ? r.notes : []).map(str).filter(Boolean).slice(0, 8),
    },
  };
}

/** A new chart state from a clean reading, keeping the current canvas size. */
export function stateFromReading(c: CleanReading, size: ChartState["size"]): ChartState {
  const rows = c.cats.map((cat, i) => [cat, ...c.series.map((sr) => sr.values[i])]);
  const dotted: Record<string, boolean> = {};
  c.series.forEach((sr) => { if (sr.dotted) dotted[sr.name] = true; });
  const s = fresh({
    type: c.type, title: c.title, subtitle: c.subtitle, source: c.source,
    data: { headers: [c.xTitle || "Category", ...c.series.map((sr) => sr.name)], rows },
    style: { prefix: c.prefix, suffix: c.suffix, decimals: c.decimals, vMin: c.lo === null ? "" : String(c.lo), vMax: c.hi === null ? "" : String(c.hi), xTitle: "", yTitle: c.yTitle, dotted },
  });
  s.size = { ...size };
  return s;
}
