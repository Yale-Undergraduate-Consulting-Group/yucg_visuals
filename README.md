# YUCG Visuals

Visual tools and standards for the Yale Undergraduate Consulting Group. The repo has two parts:

| Folder | What it is | Start here |
|---|---|---|
| [`chart-studio/`](chart-studio/) | **YUCG Data Visualization**: a Next.js app for making on-brand charts and exporting them to PNG, SVG, PDF and editable PowerPoint | [chart-studio/README.md](chart-studio/README.md) |
| [`design-system/`](design-system/) | **design.md**: the YUCG brand rules and the `yucg-` component library for web pages, with a live gallery and a worked example | [design-system/design.md](design-system/design.md) |

```
yucg_visuals/
├── chart-studio/            the chart app
│   ├── app/                 Next.js pages and the read-chart API route
│   ├── components/          chart studio UI
│   ├── lib/                 chart engine, tokens, export and PowerPoint code
│   ├── public/              logos and map data (YaleNew fonts go in public/fonts/, never committed)
│   ├── tests/               Vitest tests
│   ├── mac-helper/          optional "Copy Editable Chart" clipboard helper for macOS
│   └── fonts-template/      YaleNew @font-face template
└── design-system/
    ├── design.md            brand rules (sections 1–10) and component library (section 11)
    ├── gallery/             live page of every component, rebuilt from design.md
    ├── assets/              logo used by the gallery
    └── examples/
        └── analytics-preview/   YUCG Analytics rebuilt with the design system
```

The two parts share one brand: navy and white, square corners, YaleNew on web pages and Lato in charts. Section 10 of design.md holds the chart rules that the studio follows.

## Fonts

YaleNew is licensed to Yale and is kept out of git; `.gitignore` blocks font files anywhere in the repo. Without it, web pages fall back to Libre Caslon Text and charts use Lato.
