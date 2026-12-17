# Baton dashboard design

## Direction

A compact engineering report organized around the actual shared-memory mechanism. The first viewport contains one central Team memory / Meko datapack and its connected clients. The remaining page moves through a prompt excerpt, a comparison sheet, an attributed log and executable setup commands. Each structure serves its own content.

The color family and type pair are retained: forest green #193e35, lime #d6ef85, paper #f8f9f5 and evidence ground #edf2e8; Bricolage Grotesque headings and Manrope text, self-hosted. Code and CLI output use a monospace face. Green secondary text maintains contrast on its own surface.

## Layout

1240px maximum content measure. The desktop hero uses a heading and short explanatory/action group above a full-width network, rather than a right-hand diagram card. The network has its own mobile geometry. At 1440 × 900 the hero ends around 772px and the collapsed page is 3543px tall. At 390 × 844 the hero ends around 840px. The mobile header retains benchmark and ledger navigation.

The recall section pairs a short workflow with attributed source excerpts. The benchmark pairs a comparison table with a 232px desktop chart; supporting data tables remain available through disclosure. The ledger shows five source excerpts initially with full text and all entries available on request. Setup commands are visible and individually copyable. There are no decorative badge strips, stat-card rows, eyebrow headings or slogan pairs.

## Data and honesty

Runtime data comes exclusively from public/data/report.json and memories.json. Report values are never replaced with showcase constants. Metrics state their denominator, aggregation, agent and model scope. The current export identifies Claude but omits a model identifier, and the interface discloses that absence. Uncached tokens and cost are shown alongside more favorable measurements. Missing values remain N/A.

The diagram illustrates supported integration paths, not measured activity for every client. Its snippets are verbatim source excerpts. Replay counts derive from the memory export and include the exported total. It performs no writes. Full memory text, duplicate entries, source IDs and conversation IDs remain inspectable. Loading, errors and empty data are separate states with resource retry controls.

## Motion

One 9.6-second illustrated loop communicates note write, reviewer-rule write, Codex recall and MCP recalls. Claude Code connects through the Baton hook, Codex through baton exec, and Cursor and any MCP client through the Meko MCP server. A highlighted agent identifies the active source or recipient. Packets travel along the connectors and carry real ledger text in their titles; the current excerpt is also visible in ordinary page text.

The mobile replay count sits inside the opaque memory node; packets paint behind nodes to protect labels and the mark. The reviewer path stays in the gap above memory. A reserved three-line source area avoids cycle-driven layout shifts. Pause is keyboard accessible. The clock suspends offscreen, in a hidden document, or under prefers-reduced-motion, which shows a complete static network. Charts, numbers and ledger rows do not animate.

## Accessibility and maintenance

WCAG AA colors, visible focus, skip navigation, 44px targets, accessible Radix groups, named search, semantic tables, exact chart values, different series line patterns and reduced motion are required. There are no native select/date controls. Disclosures preserve access to full evidence without extending the initial page.

The public repository URL has not been supplied, so setup clearly requires a local checkout and provides no pretend GitHub action. No photograph is used because it would compete with the mechanism and first-viewport constraint. See DESIGN-REVIEW.md and artifacts/pass3-* for scored review, screenshots and verification evidence. No changes are authorized to packages/, fixture/ or bench/ by this dashboard work.
