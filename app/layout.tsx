import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Data Visualization | Yale Undergraduate Consulting Group",
  description: "Make charts in the YUCG house style and export them to PNG, SVG, PDF and editable PowerPoint.",
};

/* YaleNew is licensed to Yale and never committed. With its files in public/fonts/ and NEXT_PUBLIC_YALENEW=1, the interface uses it. */
const yaleNew = process.env.NEXT_PUBLIC_YALENEW === "1";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Lato draws every chart; ECharts asks for it by its real name, so it is linked here rather than through next/font. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- this root layout wraps every page */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Lato:wght@400;700&display=swap" />
        {/* eslint-disable-next-line @next/next/no-css-tags -- optional, git-ignored font file; absent by default */}
        {yaleNew && <link rel="stylesheet" href="/fonts/yalenew.css" />}
      </head>
      <body>{children}</body>
    </html>
  );
}
