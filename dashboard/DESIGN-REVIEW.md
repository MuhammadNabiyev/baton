# Baton dashboard: hero and installation review

Reviewed 17 December 2026 in Chrome through Python Playwright, at 1440 Г— 900 and 390 Г— 844. This replaces the pass-three review as the current assessment. Section scores are critical design judgments, not automated quality guarantees.

## What changed

The right side of the hero now contains an ordered, copyable installation card. GitHub is visible at entry. Installation starts from a clone, initialization identifies the Meko key and hook, and Codex execution includes recall. Claude Code's automatic hook behavior is explained immediately below the commands. The duplicated bottom setup section is removed.

The SVG network is replaced by an actual Three.js scene through React Three Fiber and Drei: physically shaded agent devices, a layered metal memory core, a reviewer source, curved tubes and traveling lime packets. One continuous 10-second clock explains note write, reviewer-rule write, Codex recall and MCP recall. The core seats a layer when the note arrives. Pointer movement adds restrained camera parallax. There is no random motion, particle cloud, glass UI or purple light.

The palette, type pair and sections below the hero are retained. The benchmark uses the owner-supplied BENCHMARK_MODEL when report.json omits it. The final ledger contains 35 entries: 29 Claude Code notes and six reviewer entries. Existing author normalization already covers claude_code:ws. Five rows show initially, long previews clamp to two lines, and all source text remains available. The recall example now deliberately selects its named calendar-day rule and seeded-loan note from this final ledger.

## Review rounds

Every section was captured at both widths in each round. Starting scores below refer to this pass's first build, not a reassessment of the committed pass-three page.

| Section | Round 1 | Round 2 | Round 3 | Round 4 / final |
| --- | ---: | ---: | ---: | ---: |
| Hero composition and 3D explanation | 7.0 | 7.8 | 8.1 | 8.6 |
| Installation card | 8.2 | 8.7 | 8.7 | 8.8 |
| Recall example | 8.1 | 8.1 | 8.6 | 8.6 |
| Benchmark | 8.6 | 8.6 | 8.6 | 8.6 |
| Memory ledger | 8.7 | 8.7 | 8.7 | 8.7 |
| Footer | 8.5 | 8.5 | 8.5 | 8.5 |

Round 1: the scene was too narrow, some labels disappeared behind the canvas, the reviewer source consumed too much vertical space, and the core label covered its stack. Desktop hero height slightly exceeded 900px. Commands were too small on desktop. The final ledger also exposed a mismatch between the recall narrative and the first selected rule.

Round 2: an orthographic composition spread the devices across the available width; code increased to 12px on desktop. The core label moved below the physical plates. The reviewer source and camera framing still required correction, and the first Html label was missing. The installation card reached the quality threshold; the hero did not.

Round 3: reviewer framing and mobile spacing improved. The recall source selection was corrected. Removing StrictMode did not resolve the missing label, so that change was reverted. The remaining root cause was label DOM ownership, resolved in round 4 by placing all Drei Html content in an explicit overlay portal outside the canvas-owned container.

Round 4: all six labels are present and readable at both widths. The scene uses the hero width without becoming a separate decorative card. The core stack remains visible beneath its mark. A final correction separated the reviewer tile from its subtitle. Both poster assets were exported from this corrected WebGL scene at 2Г— capture scale, with the same typography and labels as the live scene.

## Final weak-point pass and the three fixes

1. **Label ownership and collision:** gave Html a stable overlay portal, lowered the core label, reframed the reviewer source, and separated its tile from its subtitle. No device or central label is hidden by a packet or another label in the reviewed frames.
2. **Setup legibility versus viewport height:** enlarged desktop commands, retained 44px copy targets, made the clone link 44px tall, and tightened mobile card spacing. The headline, support, commands and scene fit the required hero limits without horizontal scrolling.
3. **Evidence consistency:** kept the final campaign JSON untouched, selected the actual notes described by the recall narrative, displayed the supplied model name, and removed obsolete missing-repository copy and the duplicate setup section.

The remaining weakness is the deliberately compact mobile scene: secondary integration labels are small but legible in the 2Г— PNG. It is static on phones to avoid downloading and running the large 3D engine for a small visualization. A photographic asset would add a competing subject and consume the first viewport; none was used.

## Size, rendering and verification

The desktop hero ends around 898px; the mobile hero around 1083px, within 1.3 Г— 844px. The collapsed desktop page is about 3286px, or 3.65 viewports. Minor final measurement differences are recorded in artifacts/pass4-browser-verification.json. Expanded evidence and Show all intentionally extend the page only when requested.

The scene is lazy loaded, with DPR capped at 1.5 and demand rendering. IntersectionObserver, page visibility and Pause stop its clock and further invalidation. Static posters cover reduced motion, mobile, absent WebGL, context loss and an unexpected scene error. The local Drei Environment is generated from studio Lightformers; no environment CDN or external font fetch is needed. Contact shadows are cached after two frames.

Screenshot captures use --use-gl=angle and SwiftShader. A separate production run without forced software rendering used Intel UHD Graphics through ANGLE / Direct3D11: 60.24 rendered frames/s at DPR 1, and 59.36 frames/s with a DPR 2 viewport capped to 1.5 (1860 ? 450 canvas). These are three-second headless samples after warm-up, not a sustained thermal benchmark across devices. The scene avoids postprocessing, uses low-segment tubes and packet spheres, and caches its environment and contact shadows to limit GPU work.

Final verification: npm run build passes; npx impeccable detect src reports no source findings; axe reports zero violations at both widths, and every visible target is at least 44px high. No browser page errors or horizontal overflow were recorded. Production smoke captures measured CLS 0.0000033 at 1440 and 0 at 390. The setup card uses a labelled section, and animated numbers expose ordinary hidden final-value text to assistive technology. The production build and requested source detector are recorded in the artifacts. The detector scans source with regex; a clean result does not substitute for rendered contrast, keyboard or layout checks. Browser checks cover all three copy controls and their success states, filters, search, full-entry disclosure, Show all, keyboard arrival and filters, absent WebGL, reduced motion, failed/empty ledger and retry. Windows clipboard newlines are normalized only in the verification assertion. The runtime clipboard text is the actual executable command.

The build produces one lazy 3D chunk of approximately **1008.54 kB raw / 276.07 kB gzip**. Mobile and reduced motion do not request it. The ordinary initial JavaScript remains separate. The Vite large-chunk warning is expected for the isolated Three/Fiber/Drei payload, and is not suppressed.

## Evidence index

Paths are relative to dashboard/.

- Final first viewports: artifacts/pass4-final-1440-viewport.png and artifacts/pass4-final-390-viewport.png.
- Full pages: artifacts/pass4-final-{1440,390}-full.png.
- Every section: artifacts/pass4-final-{1440,390}-{hero,recall,benchmark,ledger,footer}.png. The installation card is inside the hero.
- Mid-loop captures: artifacts/pass4-final-1440-{2,5,8}s.png and matching scene crops (scene-clock seconds). Mobile captures at the same review points use the static scene, as shipped.
- Reduced motion: artifacts/pass4-final-{1440,390}-reduced-motion.png and matching reduced-hero.png files.
- Missing WebGL: artifacts/pass4-final-no-webgl.png.
- Earlier critical review captures: artifacts/pass4-round{1,2,3,4}-{1440,390}-*.png.
- Shipping rendered assets: public/memory-scene.png and public/memory-scene-mobile.png.
- Browser results: artifacts/pass4-browser-verification.json.
- Rendered accessibility: artifacts/pass4-accessibility-{1440,390}.json.
- Source detector: artifacts/pass4-final-detector.txt.
- Production build and smoke check: artifacts/pass4-build.txt and artifacts/pass4-production.json.
- Hardware frame samples and DPR cap: artifacts/pass4-performance.json and artifacts/pass4-performance-dpr2.json.

No commits were created. packages/, fixture/ and bench/ were not modified. Graft's ignored local context cache was refreshed after the changes.

## Owner follow-up: first-screen composition and photograph

This follow-up changes the hero and adds the requested footer photo credit. The recall, benchmark and ledger sections remain intact. The headline and one line of supporting copy stay left; the compact setup card and GitHub link sit right. Its commands and 44px copy controls remain visible. The complete scene fits below both columns without desktop scrolling.

| Viewport | Hero bottom | Scene bottom | Desktop scroll needed |
| --- | ---: | ---: | --- |
| 1440 × 900 | 900px | 821px | None |
| 1366 × 768 | 768px | 689px | None |
| 1536 × 864 | 864px | 785px | None |
| 1920 × 1080 | 1080px | 1001px | None |
| 390 × 844 | About 1101px | About 955px | Mobile may scroll |

The first review showed that the width-only camera caused cropping on shorter screens, and the rear-device labels crowded the front devices. The camera now fits both the scene width and height. Team memory / Meko datapack has a separate row below the core rather than crossing its face. Desktop rear labels move above their devices. A second screenshot round confirmed all six labels stay inside the scene without intersecting each other, including pointer parallax at opposite corners. The mobile secondary labels were enlarged in a final optical pass, with wider device spacing to maintain clearance from the core.

The photograph is Taylor Vick's **Server room with network cabinets**, https://unsplash.com/photos/server-room-with-network-cabinets-aWslrFhs1w4, published as free to use under https://unsplash.com/license. The downloaded original was visually inspected: it contains equipment, cables and an empty data hall, with no people, faces or hands. A grayscale filter and 86% dark forest overlay retain the architecture while keeping light text and lime energy readable. The live WebGL scene and regenerated PNG posters are transparent, so the image remains behind the whole hero instead of ending at an opaque canvas rectangle.

Local WebP variants are 1280px / 1920px / 2560px wide, plus portrait crops at 480px and 800px. Files range from about 51kB to 301kB. The browser selects 1920px on the tested desktop viewports and 480px on the tested phone. The image uses srcset and asynchronous decode; its positioned layer reserves no new flow space, and measured page CLS stays below 0.001. The footer visibly credits and links Taylor Vick and Unsplash. public/hero-photo-credit.json preserves the original source and licence URL.

Final checks cover every requested viewport, the default mobile poster, reduced motion at 1366 × 768 and 390 × 844, copy feedback, footer credit, photo variant selection and off-centre pointer positions. Every desktop has one rendered line of support copy. All five rendered axe scans report zero violations, and there are no page errors or horizontal overflows. The review captures were inspected visually in both rounds and after the final mobile refinement. The scene remains the focal object against the subdued photograph. No commits were created.

Evidence, relative to dashboard/:

- First review: artifacts/pass5-round1-{1440x900,1366x768,1536x864,1920x1080,390x844}.png.
- Second review: artifacts/pass5-round2-{1440x900,1366x768,1536x864,1920x1080,390x844}.png, with matching -hero.png captures.
- Final first screens: artifacts/pass5-final-{1440x900,1366x768,1536x864,1920x1080,390x844}.png.
- Complete mobile hero: artifacts/pass5-final-390x844-hero.png.
- Reduced motion: artifacts/pass5-final-{1366x768,390x844}-reduced.png and matching -reduced-hero.png files.
- Photo credits: artifacts/pass5-final-{1440x900,1366x768,1536x864,1920x1080,390x844}-footer.png.
- Geometry, label containment, source variants and CLS: artifacts/pass5-final-verification.json.
- Accessibility: artifacts/pass5-axe-{1440x900,1366x768,1536x864,1920x1080,390x844}.json.
- Build: artifacts/pass5-build.txt.
