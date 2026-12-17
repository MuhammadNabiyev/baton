# Baton dashboard: third-pass launch review

Reviewed on 17 December 2026 at 1440 × 900 and 390 × 844. This review covers the full page, each section, and intermediate frames from repeated hero cycles. Scores are design judgments, not an automated quality guarantee.

## Review method and verdict

The starting page was archived from the clean starting HEAD under the ignored artifacts directory. Its settled screenshots were captured after scrolling through viewport-triggered animations. Early captures briefly showed zero-valued animated counters; those transient frames are excluded from the baseline assessment.

Impeccable Assessment A was an independent, read-only design reviewer. Assessment B separately ran the source detector and checked implementation details. Their findings were combined after the design assessment finished. The primary implementation then went through three screenshot rounds and a further mobile motion correction. Functional checks and axe assessed behavior separately from the visual scores.

Every shipping section now scores at least 8. The page has a specific organizing object, the shared datapack, followed by an attributed prompt excerpt, a measurement sheet, an inspectable ledger, and setup commands. The palette and type pair were strengths and remain unchanged.

## Section scores and review

| Section                        | Starting page | First redesign | Second redesign | Final |
| ------------------------------ | ------------: | -------------: | --------------: | ----: |
| Hero and shared-memory diagram |           6.5 |            7.8 |             7.8 |   8.3 |
| Recall example                 |           5.5 |            7.5 |             8.2 |   8.3 |
| Benchmark                      |           6.5 |            8.2 |             8.2 |   8.3 |
| Memory ledger                  |           6.8 |            7.3 |             8.0 |   8.1 |
| Setup                          |           6.5 |            7.0 |             8.0 |   8.0 |
| Footer                         |           7.5 |            8.2 |             8.2 |   8.2 |

### Hero: 6.5 → 8.3

Before: the large left headline and tall right-hand story card were a familiar launch-page template. The headline asserted a benefit without explaining the implementation. The card repeated its own note and rule, stopped after one play, and used completion checks that could be mistaken for measured results. The four equal metric columns added another hierarchy below it. The hero ended at 1220px on desktop and 1754px on mobile, well beyond the first viewport.

Redesign: one wide SVG network is the principal object. The headline now states the behavior: “Baton puts saved review rules in the next prompt.” Claude Code, Codex, Cursor, and any MCP client surround one central **Team memory**, with **Meko datapack** beneath it. Claude Code is labelled **Baton hook**, Codex **baton exec**, and the MCP clients **Meko MCP server**. A small reviewer source has a distinct node. Two actions lead to setup commands and benchmark evidence. There is no trust strip or metric row beneath the hero.

Motion is a 9.6-second illustrated cycle: a Claude note enters, a reviewer rule enters, Codex recalls, then Cursor and another MCP client recall. Packet tooltips and the visible source excerpt use text from memories.json. The count advances through a replay of the exported entries, with the total denominator visible. It never claims to be live activity or grows a fictional database. Only the transmitting/receiving agent is highlighted. The count fades at the seam before the replay begins again. There is an explicit Pause control, offscreen and hidden-document suspension, and a static reduced-motion frame.

The motion review initially scored 7.6 because two mobile packets crossed the mark and replay count. That triggered a diagram redesign: the count moved inside the mobile memory node, the reviewer packet was routed through the gap above it, the lower connectors gained room, and packets now pass behind opaque nodes. A reserved source-text area prevents the section from changing height between excerpts.

The independent final motion review scored it 8.0 after inspecting the rule and recall states in successive cycles at both widths. A brief partial masking as a packet emerges at the node edge remains an optional refinement; it does not obscure the memory mark, count or client names.

Residual weakness: the mobile first viewport is tightly packed. Supporting source text is small, but the headline, actions, client names and connection paths remain legible. The static and motion captures must be considered together.

### Recall example: 5.5 → 8.3

Before: the slogan heading delayed the explanation; a tall workflow and a long prompt panel repeated material from the hero and ledger. The mobile arrangement had poor rhythm and an awkward relationship between the first workflow step and its preview. Scroll-linked focus was more work to understand than the mechanism itself.

Redesign: an attributed document excerpt answers what actually reaches a prompt. The visible entries are the seeded-catalog test command and the calendar-day review rule from the ledger. Full CLI-formatted content remains available in a disclosure and through Copy. Recall, Work and Save are short sequential rows, stacked on mobile. Loading, failure and genuinely empty data have different messages; no empty recall can be copied while a request is pending or failed.

Residual weakness: the example necessarily repeats two ledger entries. It earns that repetition by showing their prompt context, attribution and binding-rule distinction rather than another marketing explanation.

### Benchmark: 6.5 → 8.3

Before: a very tall chart, outcome cells, a wide task table, extra recall metrics and repeated framing required too much scrolling. The mobile task comparison hid important columns horizontally. The model was not identified, and headline savings were visually more prominent than the source scope. The settled values themselves were valid.

Redesign: a compact comparison table places pass denominators, median shell commands, elapsed time, total tokens, uncached tokens and reported cost beside a small chart. This also exposes the less favorable uncached-token result. The primary mobile comparison fits its width. Individual task comparisons and extra recall measurements are disclosed on request. The chart has stable axes, different line patterns, keyboard controls, sample counts in tooltips, and an exact-values table.

The scope comes from report.json: 60 runs, 30 in each condition, attributed to Claude Code. **The model identifier is absent from the supplied export.** The page explicitly says so above the measurements and in detailed contexts. A model name has not been guessed or added to the data. Medians, pooled pass rates, cached-token inclusion, automated acceptance checks, export time and missing-value behavior are stated.

Residual weakness: the export cannot establish model-specific reproducibility or isolate memory as the cause of the difference. A real model identifier belongs in a future report export. This pass is limited to the dashboard and does not alter the benchmark implementation or data.

### Memory ledger: 6.8 → 8.1

Before: five full paragraphs still read as a prose wall. Badges, metadata and repeated review prefixes competed with the lesson. Animated row arrivals and layout changes did not clarify the evidence.

Redesign: a flat log shows author, entry type, UTC time, and a verbatim sentence excerpt. Each row can disclose its full source text, ID and conversation reference. Five entries show initially; Show all preserves access to every exported entry. Only authors actually present in the snapshot become filter options. Search, counts, empty results and clearing filters work together. Duplicate entries are retained and explained. There is no row-entry animation.

Residual weakness: one note uses semicolons instead of sentence boundaries and produces a longer preview. It remains faithful to the source rather than substituting a generated summary. A larger ledger would benefit from a dedicated reader view.

### Setup: 6.5 → 8.0

Before: the aspirational heading and GitHub placeholder suggested a complete public acquisition path that was not actually supplied. A visitor could click an apparently useful action and receive a placeholder notice.

Redesign: “Run Baton from a local checkout” describes the commands' real prerequisite. Install, initialize, and Codex execution commands are immediately visible and individually copyable. The public repository URL is explicitly unavailable; there is no pretend repository button. The hero action is correspondingly named Setup commands. Claude's hook behavior and MCP connection path are explained in plain text.

Residual weakness: new visitors still need the owner's real repository URL or a local checkout. This is a product-input limitation, not something visual design can honestly invent. Setup only earns 8.0, not a higher score, while that limitation remains.

### Footer: 7.5 → 8.2

Before: another parallel slogan and “Built on” phrasing repeated the hero's positioning without helping a reader act.

Redesign: compact brand, plain Meko attribution and a source-data link. No badges or decorative motion.

Residual weakness: additional project documentation could be linked when real destinations are supplied.

## AI-design tells removed

| Requested tell               | Change                                                                                                                                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Parallel slogans             | Removed the agents/knowledge hero slogan, work/knowledge heading, rediscovery/evidence heading, trace heading, starting-points table heading, head-start setup heading and one-memory footer slogan. Replaced them with mechanism, source, measurement and setup descriptions. |
| Uppercase eyebrows and pills | Removed uppercase note eyebrows, persistence/read-with-context chips and author badges. Authors and note types now appear as ordinary metadata. Filter controls carry actual author counts.                                                                                    |
| Template hero                | Replaced the diagram-in-a-right-card layout with one full-width shared-memory network. Removed the trust line and KPI strip.                                                                                                                                                   |
| Repeated section scaffolds   | The network, prompt document, measurement sheet, flat chronological log and command sequence have different structures because they answer different questions.                                                                                                                |
| Dashboard tropes             | Removed four equal stat tiles, illustrated success checks, decorative status dots, built-on strip and badge-heavy author presentation. There are no sparkle icons or arrow-in-circle buttons.                                                                                  |
| Decorative motion            | Removed number count-ups, chart drawing, outcome filling, scroll-linked workflow focus and animated ledger rows. The only moving content explains writes and recalls in the shared-memory diagram. Hover and keyboard focus remain functional states.                          |
| Vague numbers                | All measurements still come from runtime public JSON. Comparison denominators, agent, aggregation, token definitions and model-unavailable disclosure are attached to the evidence. Diagram counts are explicitly an illustrated replay with the exported total.               |

No photograph was added. The central network already explains the product and occupies a tightly constrained first viewport. A toned backdrop would introduce texture and a second visual subject without explaining any additional relationship. There is therefore no photo licence or attribution to invent.

## Size and accessibility verification

| Viewport   | Original page height | Final page height | Original hero bottom | Final hero bottom |
| ---------- | -------------------: | ----------------: | -------------------: | ----------------: |
| 1440 × 900 |               6123px |            3543px |               1220px |             772px |
| 390 × 844  |               8043px |            5248px |               1754px |             840px |

Desktop is approximately 3.94 viewports, meeting the four-screen target. Mobile is longer because evidence tables and commands stack; the complete hero, including source disclosure, fits in the requested first viewport. Expanded disclosures and Show all intentionally increase page height only after a reader asks for more.

Validation artifacts record build success, no source-detector findings, no axe violations at both widths in default and expanded states, keyboard controls, 44px target checks, filters, search, full-entry and show-all disclosures, clipboard behavior, memory/report fetch failure and retry, and an empty ledger. Normal-motion frames cover more than two cycles. Pause and offscreen suspension were verified by comparing frozen diagram DOM. Reduced motion has a static diagram and no replay button.

The source detector scans regex-matchable source only; its zero findings are not a claim that it judged layout or every accessibility criterion. A supplementary live-URL detector attempt failed with a protocol connection error. The rendered axe/browser checks supply the page-level evidence instead. Screenshots and axe do not prove smooth performance on every device or replace assistive-technology testing.

Ego Browser could inspect the page but repeatedly failed to capture screenshots. Captures therefore use the repository's already-established Playwright plus headless Chrome route. No user browser profiles or sessions were changed. Final section captures hide the unfocused skip link; keyboard focus still reveals it and Enter reaches main content.

## Screenshot and evidence index

All paths below are relative to dashboard/.

- Final full pages: `artifacts/pass3-final-1440-full.png`, `artifacts/pass3-final-390-full.png`.
- Final first viewports: `artifacts/pass3-final-1440-viewport.png`, `artifacts/pass3-final-390-viewport.png`.
- Final sections at each width: `artifacts/pass3-final-{1440,390}-{hero,recall,benchmark,ledger,setup,footer}.png`.
- Intermediate animation frames at each width: `artifacts/pass3-{1440,390}-motion-{1.1,3.1,5.3,7.6,10.7,12.7,14.9,17.2,20.3}s.png`.
- Reduced motion: `artifacts/pass3-{1440,390}-reduced-motion.png` and `artifacts/pass3-{1440,390}-reduced-motion-viewport.png`.
- Settled starting page: `artifacts/pass3-before-{1440,390}-{full,viewport,hero,recall,benchmark,ledger,setup,footer}.png`.
- Iteration captures: `artifacts/pass3-round{1,2,3}-*.png`.
- Browser checks: `artifacts/pass3-browser-verification.json`.
- Accessibility: `artifacts/pass3-accessibility-{1440,390}.json`.
- Geometry: `artifacts/pass3-final-geometry.json`.
- Requested detector: `artifacts/pass3-final-detector.txt`.

## What I would still change with more time

Supply the real public repository URL and a model-identified benchmark export. Test with a screen reader and on a lower-end phone. For much larger memory exports, provide a dedicated ledger reader with paging. Consider a second, independently recorded agent campaign before implying any benchmark conclusion about Codex or Cursor. These are specific remaining limits; adding another visual section would make this page worse.

Questions skipped: the owner supplied an explicit redesign brief and requested implementation and repeated verification, so no additional design approval was needed. No commits were created; packages/, fixture/ and bench/ were not modified.
