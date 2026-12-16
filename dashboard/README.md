# Baton dashboard

A static benchmark and memory explorer for Baton. React, TypeScript and Vite, with Recharts and Radix Toggle Group. Fonts are served locally from Fontsource.

From the repository root:

```sh
npm install
npm run dev --workspace dashboard
npm run build --workspace dashboard
npm run preview --workspace dashboard
```

The production site is `dashboard/dist/`. Vite uses a relative base, including runtime data requests, so the folder can be hosted under any URL path. No API server or environment variables are required for the dashboard.

## Replace the evidence

Replace `public/data/report.json` with the JSON from `baton bench report`, and `public/data/memories.json` with the array from `baton memories --json`. Rebuild to copy the new files into `dist/data/`, or replace the deployed JSON files directly. Data is fetched at runtime; measurements are never embedded in the components. The report parser accepts `conditions` and an `overall` alias, ignores unknown fields, and preserves null measurements. Invalid files show an error with a retry control.

The supplied snapshot is a pilot, so the page labels it accordingly. When publishing a final campaign, update the pilot wording in `src/App.tsx` and its method note. The benchmark results and author counts update automatically. The task descriptions and team rules come from the real benchmark prompts and reviews, not the measurements.

Set `REPOSITORY_URL` in `src/config.ts` when the public GitHub repository is ready. Until then, both GitHub links announce that they are placeholders.

The recall example uses unique ledger entries and the CLI's actual header, numbered reviewer rules, numbered agent notes and attribution format. It is explicitly a reconstruction, not a live search.

## Verification

Start the development server on `http://127.0.0.1:4173/`, then run:

```sh
python dashboard/scripts/verify.py 2
python dashboard/scripts/audit.py
```

Both scripts use Python Playwright with `channel='chrome'`. The first captures desktop (1440) and mobile (390), verifies filters, search, metric controls, keyboard access, copy actions, null data, error recovery, overflow and reduced motion. An optional second argument selects another server URL, including a nested static path. The second runs axe against WCAG A/AA and best-practice rules; it downloads a cached copy of axe on first use.

Screenshots and verification results are in `dashboard/artifacts/`. The original public JSON files remain unchanged.
