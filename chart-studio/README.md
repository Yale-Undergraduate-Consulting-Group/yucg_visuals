# YUCG Data Visualization (chart studio)

A Next.js app for making on-brand YUCG charts and exporting them to PNG, SVG, PDF and editable PowerPoint. Charts follow the house rules in [design.md section 10](../design-system/design.md): Lato, all text `#00346B`, centered title and legend, dashed gridlines and the studio series colors.

## Run it

From this folder:

```bash
npm install
npm run dev
```

Other scripts: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`.

## Environment

Copy `.env.example` to `.env.local`:

- `ANTHROPIC_API_KEY`: needed only for "Convert a Chart Image". Server-side only; never prefix it with `NEXT_PUBLIC_`.
- `NEXT_PUBLIC_YALENEW`: set to `1` after adding the YaleNew fonts (below).

## Fonts

YaleNew is licensed to Yale and is never committed. To use it locally, copy the `.woff2` files and `fonts-template/yalenew.css` into `public/fonts/`, then set `NEXT_PUBLIC_YALENEW=1`.

## Editable charts in PowerPoint (macOS)

`mac-helper/` installs an optional helper: after you click "Copy Editable Chart", the chart lands on your clipboard as an editable PowerPoint chart. Double-click `install.command` to install and `uninstall.command` to remove.
