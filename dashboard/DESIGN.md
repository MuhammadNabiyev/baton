# Baton dashboard design

## Direction
A forest-green field report with Bricolage Grotesque display type, Manrope text, a lime handoff diagram, and compact evidence tables. Judges read it in a bright browser at a hackathon, so the evidence surface stays light and high contrast.

The user delegated the visual decisions. Navigation and controls follow familiar web patterns. The signature is the connected Claude Code, Meko and Codex handoff. The composition puts the mechanism and its measured evidence within the first two sections.

## Tokens
Forest #193e35, lime #d6ef85, paper #f8f9f5, evidence ground #edf2e8. Muted text uses forest-tinted colours. Warm note badges identify Claude, rather than decorating the page. Bricolage Grotesque 500/600/700; Manrope 400/500/600/700. Self-host Latin subsets. Tabular numerals in all measurements.

## Layout and interaction
1240px content measure. A two-column introduction and handoff diagram; four open metric columns; split explanation and faithful recall preview; one Recharts plot; compact task evidence; a chronological author-filtered memory list; installation commands. At narrow widths, stack the reading order, keep comparison tables scrollable, wrap code only where doing so preserves meaning, and retain accessible labels. Author and metric controls use Radix Toggle Group. Missing samples remain absent.

## Evidence and states
Fetch data relative to Vite's base at runtime. Display recorded scope and any unequal sample counts, simulated reviews, pooled pass rates, median aggregation, Claude-only cost and unavailable values. JSON loading and error retry states, empty author/search results, clipboard feedback, and a clearly labeled GitHub placeholder are part of the design. Focus rings and reduced motion are required. No invented campaign numbers.

## Explanatory motion
Motion handles the single authored handoff, scroll-linked prompt focus, evidence and filter continuity. Handoff arrivals use 550ms with cubic-bezier(0.16, 1, 0.3, 1), staged over 4.35s. It plays once when ledger data is ready, then rests; replay starts a fresh declarative sequence. Note and rule excerpts come from memories.json. Green checks are explicitly an illustration, not a Codex benchmark result.

Only transforms and opacity animate. The learning curve uses a scaled SVG clip rectangle so axes stay still. Run outcomes fill in index order; values remain readable throughout. NumberFlow formats runtime evidence in en-US. Ledger filtering uses Motion layout transitions and bounded arrival delays.

Reduced motion shows completed states immediately, including replay. At 390px the handoff remains visible and the workflow preview stays in view; the three steps are also keyboard-operable buttons. Loading slots preserve section geometry. Data failures are distinct from empty datasets and each resource can be retried independently.
