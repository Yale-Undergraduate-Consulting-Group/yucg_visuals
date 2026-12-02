import { describe, expect, it } from "vitest";
import { normalizeExtraction, sourceLine, stateFromReading, titleCase } from "@/lib/chart-studio/convert";
import { matrixToData, pasteBlock, remapColors, transpose } from "@/lib/chart-studio/data";
import { buildOption } from "@/lib/chart-studio/engine";
import { makeFmt, parseNum } from "@/lib/chart-studio/format";
import { excelFormat } from "@/lib/chart-studio/pptx";
import { DEFAULT_STYLE, fresh, stateFromFile, TEMPLATES } from "@/lib/chart-studio/templates";
import { TYPES } from "@/lib/chart-studio/tokens";

const typeIds = TYPES.map((t) => t[0]);

describe("chart engine", () => {
  it("builds every template × chart type × size × setting in Lato with no logo", () => {
    const errs: string[] = [];
    let n = 0;
    for (const tp of TEMPLATES) for (const ty of typeIds) for (const [w, h] of [[960, 540], [540, 960], [400, 300]])
      for (const labels of [true, false]) for (const legend of ["top", "right", "bottom", "none"] as const) for (const yTitle of ["", "Arrivals (Millions)"]) {
        const s = fresh(tp.s);
        Object.assign(s, { type: ty, size: { w, h } });
        Object.assign(s.style, { labels, legend, xTitle: "X", yTitle, mark: true, font: "Times New Roman" });
        n++;
        try {
          const o = buildOption(s).option;
          if (o.graphic.some((g: { type: string }) => g.type === "image")) errs.push(`${tp.name}/${ty}: logo drawn`);
          if (!/Lato/.test(o.textStyle.fontFamily)) errs.push(`${tp.name}/${ty}: font ${o.textStyle.fontFamily}`);
        } catch (e) {
          errs.push(`${tp.name}/${ty}: ${e}`);
        }
      }
    expect(n).toBe(TEMPLATES.length * typeIds.length * 3 * 2 * 4 * 2);
    expect(errs).toEqual([]);
  });

  it("is white on screen and transparent on export", () => {
    const s = fresh(TEMPLATES[0].s);
    expect(buildOption(s).option.backgroundColor).toBe("#ffffff");
    expect(buildOption(s, { exporting: true }).option.backgroundColor).toBe("rgba(0,0,0,0)");
  });

  it("draws no white outlines in transparent exports", () => {
    const whites = new Set<string>();
    for (const tp of TEMPLATES) for (const ty of typeIds) {
      const s = fresh(tp.s);
      s.type = ty;
      if (/"borderColor":"#ffffff"/.test(JSON.stringify(buildOption(s, { exporting: true }).option))) whites.add(ty);
    }
    expect([...whites]).toEqual([]);
  });

  it("keeps all chart text YUCG navy on light backgrounds", () => {
    const o = buildOption(fresh(TEMPLATES[1].s)).option;
    const texts = o.graphic.filter((g: { type: string }) => g.type === "text").map((g: { style: { fill: string } }) => g.style.fill);
    expect(new Set(texts)).toEqual(new Set(["#00346b"]));
  });

  it("draws fitted series dotted in their actual series' colour", () => {
    const o = buildOption(fresh(TEMPLATES[0].s)).option;
    const [canA, canF, usaA, usaF] = o.series;
    expect([canA.lineStyle.type, canF.lineStyle.type]).toEqual(["solid", "dotted"]);
    expect(canF.lineStyle.color).toBe(canA.lineStyle.color);
    expect(usaF.lineStyle.color).toBe(usaA.lineStyle.color);
    expect(usaA.lineStyle.color).not.toBe(canA.lineStyle.color);
  });

  it("is deterministic", () => {
    const s = fresh(TEMPLATES[3].s);
    expect(JSON.stringify(buildOption(s).option)).toBe(JSON.stringify(buildOption(structuredClone(s)).option));
  });
});

describe("chart-image converter", () => {
  it.each([
    ["LIVE MUSIC BARRIERS TO ENTRY: PRICE OF TICKET", [], "Live Music Barriers to Entry: Price of Ticket"],
    ["Turkey Arrivals from USA & Canada: Actual vs. Fitted (Pooled HAC)", [], "Turkey Arrivals from USA & Canada: Actual vs. Fitted (Pooled HAC)"],
    ["GEN Z SPENDING ON LIVE EVENTS, 2020-2025", [], "Gen Z Spending on Live Events, 2020-2025"],
    ["THE STATE OF AI IN THE U.S.", [], "The State of AI in the U.S."],
    ["JOIN US: WHAT'S NEXT FOR IT SPENDING", ["IT"], "Join Us: What's Next for IT Spending"],
  ])("title-cases %s", (text, acr, want) => {
    expect(titleCase(text, acr as string[])).toBe(want);
  });

  it("writes the source line", () => {
    expect(sourceLine("SOURCE: LUMINATE U.S. MUSIC 360")).toBe("Source: Luminate U.S. Music 360");
  });

  const noisy = {
    chartType: "Line", title: "LIVE MUSIC BARRIERS TO ENTRY: PRICE OF TICKET",
    subtitle: "Share of U.S. live event attendees who selected “cost of ticket” as a factor that would\nkeep them from going",
    source: "SOURCE: LUMINATE U.S. MUSIC 360", categories: ["Q1 2024", "Q2", "Q3", "Q4", "Q1 2025", "Q2", "Q3", "Q4", "Q1 2026"],
    series: [
      { name: "U.S. gen pop", values: ["59.2", 58.9, 58.1, 57.04, 59, 55.8, "59%", 54.2, 52.9], style: "solid" },
      { name: "Gen Z", values: [74.8, 67.1, 64.9, 68.2, 69.1, 54.1, 61.8, 57], style: "solid" },
      { name: "Gen Z", values: [1, 2, 3, 4, 5, 6, 7, 8, 9], style: "dotted" },
    ],
    axisMin: 50, axisMax: 80, axisStep: 5, valueSuffix: "%", decimals: 0, valuesFromLabels: false, acronyms: ["U.S."], notes: ["Values estimated from gridlines."],
  };
  const r1 = normalizeExtraction(noisy);

  it("gives identical results for the same reading", () => {
    expect(JSON.stringify(r1)).toBe(JSON.stringify(normalizeExtraction(structuredClone(noisy))));
  });
  it("normalises the reading", () => {
    const c = r1.clean!;
    expect(c.type).toBe("line");
    expect(c.series[1].values).toEqual([75, 67, 65, 68, 69, 54, 62, 57, null]); // whole numbers on a 5-point axis
    expect([c.series[0].values[0], c.series[0].values[6]]).toEqual([59, 59]); // "59.2" and "59%" parsed
    expect(c.series[2].name).toBe("Gen Z (2)");
    expect(r1.issues.some((x) => /had 8 values/.test(x))).toBe(true);
    expect(c.subtitle).not.toMatch(/\n/);
  });
  it("keeps 2 decimals on a small-scale axis", () => {
    const small = normalizeExtraction({ chartType: "line", categories: ["2009", "2010"], series: [{ name: "USA Actual", values: [0.6731, 0.6412] }], axisMin: 0, axisMax: 1.6, axisStep: 0.2, decimals: 1, valuesFromLabels: false });
    expect(small.clean!.series[0].values).toEqual([0.67, 0.64]);
  });
  it("keeps printed labels exactly", () => {
    const lab = normalizeExtraction({ chartType: "column", categories: ["A", "B"], series: [{ name: "Revenue", values: [4.25, 6.1] }], decimals: 2, valuesFromLabels: true, valuePrefix: "$", valueSuffix: "B" });
    expect(lab.clean!.series[0].values).toEqual([4.25, 6.1]);
  });
  it("rejects garbage cleanly", () => {
    expect(normalizeExtraction("nope").clean).toBeNull();
    expect(normalizeExtraction({ series: [] }).clean).toBeNull();
  });
  it("builds the converted chart with its axis range and dotted series", () => {
    const o = buildOption(stateFromReading(r1.clean!, { w: 960, h: 540 })).option;
    expect(o.series).toHaveLength(3);
    expect([o.yAxis.min, o.yAxis.max]).toEqual([50, 80]);
    expect(o.series[2].lineStyle.type).toBe("dotted");
  });
});

describe("data and formatting", () => {
  it("parses numbers the way people type them", () => {
    expect(["1,250", "$4.2", "59%", "(12)", "", "abc"].map(parseNum)).toEqual([1250, 4.2, 59, -12, null, null]);
  });
  it("formats numbers with prefix, suffix and compact units", () => {
    expect(makeFmt({ ...DEFAULT_STYLE, prefix: "$", suffix: "B", decimals: 1 })(4.25)).toBe("$4.3B");
    expect(makeFmt({ ...DEFAULT_STYLE, compact: true })(12500)).toBe("12.5K");
    expect(makeFmt({ ...DEFAULT_STYLE, decimals: 0 })(-3)).toBe("−3");
  });
  it("builds Excel number formats for PowerPoint", () => {
    expect(excelFormat({ ...DEFAULT_STYLE, prefix: "$", suffix: "B", decimals: 1 })).toBe('"$"#,##0.0"B"');
    expect(excelFormat({ ...DEFAULT_STYLE, suffix: "%" })).toBe('#,##0"%"');
  });
  it("reads a matrix, pastes blocks and transposes", () => {
    const d = matrixToData([["Year", "A", "B"], ["2024", "1", "2"], ["2025", "3", ""]]);
    expect(d).toEqual({ headers: ["Year", "A", "B"], rows: [["2024", 1, 2], ["2025", 3, null]] });
    const p = pasteBlock(d, "9\t8\t7\n6\t5\t4", 1, 1);
    expect(p.data.headers).toHaveLength(4);
    expect(p.data.rows[1]).toEqual(["2025", 9, 8, 7]);
    expect(transpose(d).headers).toEqual(["Year", "2024", "2025"]);
  });
  it("shifts colour overrides when a column is deleted", () => {
    expect(remapColors({ 0: "#a", 1: "#b", 2: "#c" }, 2)).toEqual({ 0: "#a", 1: "#c" });
  });
  it("opens saved files and enforces the house style", () => {
    const s = stateFromFile({ app: "YUCG Data Visualization", version: 1, chart: { ...fresh(TEMPLATES[1].s), style: { ...DEFAULT_STYLE, font: "Comic Sans", mark: true } } });
    expect(s?.style.font).toBe("Lato");
    expect(s?.style.mark).toBe(false);
    expect(stateFromFile({ nope: true })).toBeNull();
  });
});
