# YUCG Visuals

Visual tools and standards for the Yale Undergraduate Consulting Group.

| Folder | What it is |
|---|---|
| `app/`, `components/`, `lib/` | **YUCG Data Visualization**: a Next.js app for making on-brand charts and exporting them to PNG, SVG, PDF and editable PowerPoint |
| [`design-system/`](design-system/) | **design.md** (brand rules and the `yucg-` component library) and a live gallery of every component |
| [`analytics-preview/`](analytics-preview/) | A working preview of YUCG Analytics restyled with the design system. Open `index.html` in a browser; results use example data |

## Run the chart app

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and add an `ANTHROPIC_API_KEY` only if you need "Convert a Chart Image".

## Fonts

YaleNew is licensed to Yale and is kept out of git. To use it locally, copy the font files into `public/fonts/` and set `NEXT_PUBLIC_YALENEW=1`. Without it, pages fall back to Libre Caslon Text and charts use Lato.
