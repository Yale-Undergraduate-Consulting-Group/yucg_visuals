"use client";
import dynamic from "next/dynamic";

/** The studio draws with browser-only libraries (ECharts, PptxGenJS), so it renders on the client only. */
export const ChartStudioLoader = dynamic(() => import("./ChartStudio"), {
  ssr: false,
  loading: () => <p style={{ padding: 40, color: "#737884" }}>Loading the studio…</p>,
});
