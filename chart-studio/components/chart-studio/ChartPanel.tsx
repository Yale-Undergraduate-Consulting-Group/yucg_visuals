"use client";
import { useEffect, useRef, useState } from "react";
import { CONV_VERSION, normalizeExtraction, stateFromReading } from "@/lib/chart-studio/convert";
import { fresh, TEMPLATES } from "@/lib/chart-studio/templates";
import { TYPES } from "@/lib/chart-studio/tokens";
import type { ChartState } from "@/lib/chart-studio/types";
import type { ChartHistory } from "./useChartHistory";

interface Props {
  h: ChartHistory;
  say: (m: string) => void;
  showChart: () => void;
  showData: () => void;
}

const ERRORS: Record<string, string> = {
  not_configured: "Converting a chart image needs ANTHROPIC_API_KEY set on the server. See the README.",
  rate_limited: "Too many requests just now. Try again in a minute.",
  image_rejected: "That image couldn’t be read. Try a PNG or JPEG screenshot under 20 MB.",
  invalid_json: "Claude’s reading came back incomplete. Try again, or crop the image to just the chart.",
  refused: "Claude couldn’t read this image. Try a clearer screenshot of the chart.",
};

async function fingerprint(file: File) {
  try {
    const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}
const convKey = (hash: string) => `yucg-conv-${CONV_VERSION}-${hash}`;

interface Review { url: string; summary: string; notes: string[]; undo: ChartState }

export function ChartPanel({ h, say, showChart, showData }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [over, setOver] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const lastFile = useRef<File | null>(null);
  const input = useRef<HTMLInputElement>(null);

  /** Claude reads the image (server route), this code validates it and redraws it in YUCG style. Same image → same chart. */
  const convert = async (file: File | undefined, readAgain = false) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) { say("Use a PNG, JPEG, WebP or GIF image of the chart."); return; }
    lastFile.current = file;
    const hash = await fingerprint(file);
    let reading: unknown = null, reused = false;
    if (!readAgain && hash) {
      try { reading = JSON.parse(localStorage.getItem(convKey(hash)) || "null"); reused = !!reading; } catch { /* no saved reading */ }
    }
    if (!reading) {
      ctl.current?.abort();
      ctl.current = new AbortController();
      const t0 = Date.now();
      setBusy("Reading the chart…");
      const tick = setInterval(() => setBusy(`Reading every label and value… ${Math.round((Date.now() - t0) / 1000)} s (usually under a minute)`), 1000);
      try {
        const body = new FormData();
        body.append("image", file);
        const res = await fetch("/api/read-chart", { method: "POST", body, signal: ctl.current.signal });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) { say(ERRORS[json.error] || "Something went wrong reading the chart. Try again."); return; }
        reading = json.reading;
      } catch (e) {
        say((e as Error)?.name === "AbortError" ? "Stopped." : "Something went wrong reading the chart. Try again.");
        return;
      } finally {
        clearInterval(tick);
        setBusy(null);
      }
    }
    const { clean, issues } = normalizeExtraction(reading);
    if (!clean) { say(issues[0] + " Crop the image to just the chart and try Read Again."); return; }
    if (hash && !reused) { try { localStorage.setItem(convKey(hash), JSON.stringify(reading)); } catch { /* storage full */ } }
    h.commit();
    const before: ChartState = structuredClone(h.get());
    const next = stateFromReading(clean, before.size);
    h.replace(next);
    const typeName = TYPES.find((t) => t[0] === clean.type)![1].toLowerCase();
    setReview((r) => {
      if (r) URL.revokeObjectURL(r.url);
      return {
        url: URL.createObjectURL(file),
        undo: before,
        notes: [...issues, ...clean.notes],
        summary: `Rebuilt as a ${typeName} chart: ${clean.series.length} series × ${clean.cats.length} points. `
          + (clean.fromLabels ? "Values come from the chart’s own labels." : `Values were measured from the gridlines and rounded to ${clean.decimals ? clean.decimals + " decimal place" + (clean.decimals > 1 ? "s" : "") : "whole numbers"}; check them against the original.`)
          + (reused ? " This image was read before, so the saved reading was reused." : ""),
      };
    });
    say(reused ? "Same image as before: saved reading reused" : "Chart converted to YUCG style");
  };
  // Paste a screenshot anywhere (except into a data cell or text field) to convert it.
  const convertLatest = useRef(convert);
  useEffect(() => { convertLatest.current = convert; });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.(".grid, input, textarea")) return;
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
      if (f) { e.preventDefault(); showChart(); convertLatest.current(f); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [showChart]);

  const loadTemplate = (i: number) => {
    const s = fresh(TEMPLATES[i].s);
    s.size = h.get().size;
    s.style.background = h.get().style.background;
    h.replace(s);
    say(`Loaded “${TEMPLATES[i].name}” with example data`);
  };

  return (
    <>
      <div className="sec">
        <h2>Convert a Chart Image</h2>
        <p className="hint">Upload, drop or paste a screenshot of any chart. Claude reads every label and value, then rebuilds it here in YUCG style for you to check and export.</p>
        {busy ? (
          <div className="conv-status"><span>{busy}</span><button className="btn" onClick={() => ctl.current?.abort()}>Stop</button></div>
        ) : (
          <div
            className={"drop" + (over ? " over" : "")}
            onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={(e) => { e.preventDefault(); setOver(false); }}
            onDrop={(e) => { e.preventDefault(); setOver(false); convert([...e.dataTransfer.files].find((f) => f.type.startsWith("image/"))); }}
          >
            Drop or paste a chart image here, or{" "}
            <button className="btn primary" style={{ marginLeft: 4 }} onClick={() => input.current?.click()}>Choose Image</button>
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; convert(f); }} />
          </div>
        )}
        {review && (
          <div className="conv-review">
            <span className="lbl">Original</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL */}
            <img src={review.url} alt="The chart image you uploaded" />
            <p className="conv-note">{review.summary}</p>
            <ul>{review.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            <div className="dtools">
              <button className="btn" onClick={showData}>Check the Numbers</button>
              <button className="btn" title="Ask Claude to read this image again and replace the saved reading" onClick={() => lastFile.current && convert(lastFile.current, true)}>Read Again</button>
              <button className="btn" onClick={() => { h.replace(review.undo); URL.revokeObjectURL(review.url); setReview(null); say("Conversion undone"); }}>Undo Conversion</button>
            </div>
          </div>
        )}
      </div>
      <div className="sec">
        <h2>Chart Type</h2>
        <div className="types">
          {TYPES.map(([id, name, svg]) => (
            <button key={id} className="type" aria-pressed={h.state.type === id} onClick={() => h.update((d) => { d.type = id; })}>
              <svg viewBox="0 0 40 28" fill="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="sec">
        <h2>Start from a Template</h2>
        <p className="hint">Each template loads example data you can overwrite.</p>
        <div className="tpls">
          {TEMPLATES.map((tp, i) => (
            <button key={tp.name} className="tpl" onClick={() => loadTemplate(i)}><b>{tp.name}</b><span>{tp.note}</span></button>
          ))}
        </div>
      </div>
    </>
  );
}
