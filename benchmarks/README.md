# G-FORCE performance and play tests

Open **dist/results.html** for the measured comparison. Open **dist/benchmark.html** for a new run. Both files live beside the game. The launcher uses a fresh in-memory game, plays through the five levels in real time, mutes audio, and never saves scores or fetches a ranking. Keep the tab visible until the report appears. An interrupted or simulated run cannot pass hardware checks.

## Reproduce the tests

From the game directory with Node 26, run the following commands.

```sh
npm ci
npm run build
npm test
npm run bench -- run.json
npm run bench:switch -- switch.json
node benchmarks/placement.mjs placement.json
node benchmarks/preparation.mjs heights.json
PERF_STRICT=1 PERF_STRETCH=1 npm run bench
```

Strict mode enforces raw standalone size below 3,000,000 bytes and a 95th percentile below 16 ms for editing. Stretch mode adds a compressed initial response below 300,000 bytes with all three separate textures, edit p95 below 8 ms and edit p99 below 12 ms. Both flags can be combined. Each run performs eight warmup edits and 30 measured height changes per level. Timed work includes the spline, geometry, clearance, full simulation and miniature refresh. The editor setup benchmark starts a new map and evaluates its empty route. It excludes the first screen paint.

For each route the benchmark checks the two mesh centre lines recovered independently from vertices and normals, closure, frame continuity, camera endpoints, seat position and minimum clearance. It uses a 0.03 mm numerical tolerance for rail position. The original course definitions and scoring rules remain unchanged. The five stored routes exercise the normal game, and cannot prove that every free-form creation looks correct.

**benchmarks/results** contains three rounds on Apple M1 with Node 26 for each build. The report compares paired-1 through paired-3 (the previous build) with release-1 through release-3. Each pair runs the earlier build first. The earlier series named previous and sprint measured an intermediate version before the mountain mesh moved into the worker. Before, after and current document the first optimization passes. The original build used NO_PREP=1. Each pair uses the same edit sequence. The report shows the median of each percentile across the three rounds and the worst single edit. The prepared scene column times only main-thread assembly after data generation. Standalone size includes the engine, WebP assets, worker, interface and benchmark controller. The archive also contains source materials, tools and reports.

The HTTP byte comparison counts gzip HTML and the original WebP bodies served by the included server. It excludes headers and latency. Texture URLs depend on image content. A test reconstructs the exact standalone HTML from the four responses. A change to the HTML alone leaves all texture URLs valid. Transfer floors represent an ideal 50 Mbps connection, with no decoding, driver startup or rendering.

The level change test alternates two paths through the current build. It performs one warmup pair and five measured pairs per destination for levels 2 to 5. The on-demand path builds the model from scratch. The prepared path consumes the arrays that a worker generates during the previous ride. Each sample resets the two height caches and then builds the editor, creates its first track and runs the simulator. The test verifies that the scores, clearance and vertex counts agree. Worker preparation, frame scheduling, uploads, painting, and GPU execution are outside this timed section.

The offline report is a snapshot of the recorded runs. Regenerate it with **npm run bench:report**. The frame data comes from separate Apple software OpenGL runs with the same three camera poses, renderer settings, dimensions and course. The first frame includes startup work. Comparing counts of submitted triangles is more stable than comparing those wall times. GPU frame rates cannot be inferred from these captures. The visibility.json comparison used the same Split Ridge route, a 480 × 270 drawing buffer, a stationary miniature, 22% of boarding and the front seat at 21 m. The paired PNG files matched byte for byte in all three views. The table counts all submitted triangles, including reflections and shadows. The final change transferred mountain mesh preparation to the worker. Its positions, face indices, colours, UVs and normals matched on all five maps and the free-build valley. Frames.json and the comparison slider are retained from an earlier rendering pass.

## Real device and network tests

For three consecutive desktop runs on the project Mac, double-click **Run 3 Chrome Benchmarks.command** once. Leave Chrome in front at the same window size for about six minutes. Each run uses a fresh temporary profile and plays all five courses. The launcher writes individual reports and a running `summary.json` in a new `Chrome-results/series-…` folder. It calculates medians only for three valid runs with the same game and drawing-buffer sizes. Missing a performance target does not stop the next run. If Chrome produces no report, the launcher stops to avoid repeated failed launches.

On the project Mac, double-click **Run Chrome Benchmark.command** in Finder. With the local Playwright dependency in .data/chrome-bench it runs the desktop test in a temporary Chrome profile and reveals the JSON in Chrome-results. The launcher checks for the local server before starting Chrome. The recorded blank-page cadence gives a comparison for game FPS. If the optional tools are absent, it opens the standalone test selector instead. The portable ZIP excludes installed dependencies. Open **dist/results.html** and select the new JSON to compare locally alongside all ten saved desktop runs. The report accepts completed desktop runs with the same network settings, a cached second visit, WebGL and uninterrupted boarding. It flags changes in drawing-buffer size. Only timing data from the ten desktop runs is included in the portable comparison. The raw files remain in Chrome-results. The second and third runs measured 2,779,641-byte and 2,780,573-byte standalone builds respectively. The report flags size differences when comparing a later build. Identical byte counts alone cannot establish that two builds are identical.

### After the second Chrome run

The repeat completed 5,415 ride intervals at 60 fps with none over 50 ms. The empty tab also delivered 60 fps. All five long boarding intervals occurred at a rounded 12% of the transition. The worst interval fell from 1,001.2 ms to 91.5 ms, while boarding p95 increased from 17.9 ms to 22.9 ms. The script recorded 25 actions and 18 track builds. Small samples mean the edit p95 is the slowest sample and the slider timing is a single observation.

The subsequent build adds three diagnostics. The number of committed routes reusing an exact preview appears in `previewHits`. The `perRide[].previewed` flag confirms submission of the finished track to offscreen rendering before that ride. The `warmupDrawMs` series times submission of all offscreen previews, including provisional layouts. These are CPU timings. They cannot establish when the GPU finished. Check the boarding p95 and maximum alongside the count above 50 ms on a fresh Chrome run. Compare on the same display and buffer size. Keep the 120 fps goal for a separate high-refresh test.

The handoff-base and handoff files record three paired local CPU runs before and after the follow-up changes. Each round tests 150 edits per build. The third Chrome test measured the follow-up build.

### Third Chrome run and editor changes

Chrome recorded no intervals over 50 ms during the 1,157 boarding and 5,415 ride intervals in the third run. The empty tab and all rides averaged 60 fps. All five tracks had been prepared before boarding and all 12 suggested points used a preview. The longest of ten offscreen submissions took 183.8 ms. This work happened outside the measured boarding and ride intervals. The cold start rose from 289.6 to 691.5 ms. Most of the difference came between bootMs.programs and bootMs.submitted. That interval includes the first editor draw and overlay and cannot isolate driver compilation by itself.

The build after run 3 queues the lens shader earlier and preserves the station panels on edits. It adds editor callback intervals to `editor`, including idle time between actions. The timer resets during a ride. The `builds` array retains every rebuild, including initialization, and splits route evaluation from geometry. Each scripted action includes the time before entering the next animation callback and the time inside that callback through draw submission. The original targets, input timing and sample counts remain unchanged.

The saved editor-comparison.json contains three local CPU rounds per build. The median of the p95 values increased from 4.62 to 4.76 ms and the median p99 increased from 5.74 to 7.43 ms. These CPU runs exercise arbitrary edits and exclude rendering. The separate 320 × 180 Apple software rendering check covered the initial Split Ridge track, its suggested point, a five-metre raise and the return to the original height. Each edit formerly linked one new program. The new build linked none during those three edits, and the four corresponding images matched byte for byte. The runtime impact in Chrome remains unmeasured.

### Fourth Chrome run and suggested placements

The fourth desktop run used a 2,781,353-byte standalone build. It completed all five levels at 2400 × 1476. Of 25 actions, 24 finished in under 33 ms and the p95 was 28.9 ms. Four of 18 rebuilds reached or exceeded 8 ms. The slowest rebuild was the first suggested point on First Link, which spent 11.9 ms on geometry and 0.2 ms evaluating the route.

The new editor timing series found two intervals over 50 ms among 411 samples. The longest interval was 175.6 ms. The longest offscreen submission took 175.4 ms. Those measurements have no common timestamp in run 4. The follow-up benchmark records the start and duration of preparation tasks in `background` and lists contemporaneous work in `editorStalls`. Overlap can identify candidates for further profiling. It cannot establish causation. The launcher now checks for zero long editor intervals alongside the existing boarding and ride checks. Earlier files lack that pass flag.

The build after run 4 prepares the rails for one displayed suggestion while idle. The current edit still has to match the evaluated layout, gap and display mode. The `staged` flag on each build records actual reuse. The three image uploads and the initial landscape and track setup can run in separate idle callbacks. Runs 5–7 measured these changes in Chrome.

The placement benchmark covers the twelve suggested points on four levels. The height lesson uses a slider and is excluded from that benchmark. Both paths reuse an evaluated layout, alternate order and run four warmups followed by twenty measurements per point. Compare `direct` with `staged` to measure the cost at placement. The `combined` distribution includes preparation and placement for each sample. It cannot be obtained by adding two percentiles. These CPU results exclude GPU work, the time waiting for a frame, and arbitrary free placement.

### Chrome runs 5–7

The three-run launcher completed 15 rides on the 2,782,925-byte build. Series files desktop-1 through desktop-3 correspond to runs 5 through 7 in the portable comparison. Each recorded 7 of 13 checks passing at 2400 × 1476. The median cold and cached ready times were 214.2 and 130.2 ms. All three empty tabs and all three overall ride measurements averaged 60 fps. Overall cadence, slowest level cadence and worst level p99 missed the 120 fps and 10 ms targets. No interval exceeded 50 ms across 3,461 boarding and 16,251 ride samples.

The editor missed the remaining three targets. All four stalls in 1,248 editor intervals occurred on First Link before the automated input began. Each first offscreen draw coincided with a stall, and the second run also had a stall during rail and shader work. All six action times at or above 33 ms occurred when opening Rock Hop or The Narrows. Of the 54 rebuilds, nine took at least 8 ms. In each run these were initialization, opening Rock Hop and raising the track in that lesson.

The 36 suggested placements all reused prepared geometry. Their median rebuild took 1.9 ms, compared with 4.9 ms across 12 placements on run 4. This measures the work during placement. It excludes preparation and the wait for the next draw. The full sequence includes one slider edit per run. That edit took 15.8, 15.9 and 15.3 ms and determined each run’s rebuild p95 because there were just 18 rebuilds. The median of the three action p95 values was 36.6 ms. These comparisons use a single earlier run and cannot isolate the effect of a specific change.

### Editor changes after runs 5–7

The new build takes terrain contacts and proximity intervals for the five untouched opening layouts from the build step. The game checks every normalized node and the sample count before using them. Edited tracks and server verification use the live terrain sweep. Both paths simulate acceleration, forces and score at the same time step.

During steady riding, the next editor uses worker-generated terrain. It prepares the curve, simulation, rail meshes and shaders in separate idle jobs. The prebuilt model applies only to the same level, layout, drawing state, selected point and display mode. Unfinished work falls back to the normal path. Each build record identifies a reused editor in `preparedOpening`, a suggested placement in `staged` or a prebuilt slider position in `preparedHeight`. The timing from the action through drawing submission and the full count of 18 rebuilds remain in the report.

Rock Hop permits 25 integer heights. The game prepares detached geometry for the 24 alternatives when idle time is available during the prior ride. It retains only the meshes and the node values needed to validate a hit. It recomputes physics on each change. A prepared option can be consumed once. An unmatched edit or an unavailable worker uses the direct path. `benchmarks/preparation.mjs` measures both paths for every height in alternating order and reports the total cost of preparing the options separately. Preparing unused options costs time and memory, so compare ride p99 and the number of prepared options on real devices.

The first offscreen preview now separates shader preparation, model drawing, reflection and world drawing. The renderer restores the previous render target after each job. `background` lists individual jobs, including deferred work for the next course. `warmupDrawMs` sums the submission times for each completed preview, excluding idle gaps. Use `editorStalls` and frame timings to evaluate responsiveness. The 13 desktop checks and network conditions are unchanged.

Run **Run 3 Chrome Benchmarks.command** with the Chrome window in front. The summary now includes the number of prepared openings, prepared slider options and slider hits. Compare to runs 5–7 at the same 2400 × 1476 drawing buffer. A 120 Hz display and matching browser cadence are still required to validate the 120 fps goal.

### Chrome runs 8–10

The second series ran the 2,790,774-byte build in three fresh Chrome profiles. The browser, renderer, viewport, drawing buffer (2400 × 1476), network settings and action sequence matched runs 5–7. The action and build percentiles were recomputed from all 75 actions and 54 rebuilds. The table uses the median of each series’ three per-run values, except for the stall totals.

| Measure | Runs 5–7 | Runs 8–10 | Desktop target |
| --- | ---: | ---: | ---: |
| Checks passed per run | 7/13 | 10/13 | 13/13 |
| Action to draw p95 | 36.6 ms | 18.9 ms | <33 ms |
| Rebuild p95 | 15.8 ms | 7.8 ms | <8 ms |
| Editor intervals over 50 ms | 4/1,248 | 0/1,251 | 0 |
| Boarding intervals over 50 ms | 0/3,461 | 0/3,466 | 0 |
| Ride intervals over 50 ms | 0/16,251 | 0/16,250 | 0 |
| Cold ready | 214.2 ms | 211.9 ms | <1,500 ms |
| Cached ready | 130.2 ms | 133 ms | <300 ms |
| Overall ride rate | 60 fps | 60 fps | ≥120 fps |
| Slowest level rate | 60 fps | 60 fps | ≥120 fps |
| Worst level p99 | 18 ms | 17.9 ms | ≤10 ms |

All 12 level changes used a prepared editor, and all 15 rides had a completed preview. The longest level change across the series took 18.2 ms, down from 44.3 ms. Across the 75 scripted actions the maximum was 20.4 ms. Rock Hop’s single slider change per run rebuilt in 3.4, 3.3 and 3.6 ms. Across each run’s 24 idle jobs, slider preparation took 91.1, 92.0 and 91.8 ms in total. The longest individual job took 9 ms. The cost of this speculative work matters on slower devices and faster displays.

Each run’s slowest rebuild was First Link’s initial track. It took 7.6, 7.8 and 7.8 ms. The longest editor interval across the series was 47.4 ms, and the longest recorded background task was a 47 ms rock texture upload. The reports do not establish that the upload caused that interval.

All three blank tabs measured 60 fps. Overall rate, minimum per-level rate and worst-level p99 missed their targets in all three runs. Verify those targets on a setup capable of maintaining 120 fps in the blank tab. The scripted series does not measure first-time player behavior.

### Testing on additional devices

Open **dist/benchmark.html** on a capable computer with a 120 Hz or faster display and on an actual 60 Hz phone. From the bundled server, the path is **/benchmark.html**. Run with native display resolution, record the browser and device model, and leave the tab in front. Use a fresh browser profile for the cold test. Repeat in that profile for a cached visit. Results are saved locally as JSON. File URLs cannot measure network loads. WebGL detection cannot confirm hardware acceleration on every browser.

For a reproducible 50 Mbps run on an available desktop display, install the optional test dependencies outside the project. This keeps them out of the game build and its lockfile.

```sh
TEST_DEPS=$(mktemp -d)
npm install --prefix "$TEST_DEPS" playwright@1.64.1 happy-dom@21.0.4 @napi-rs/canvas@0.1.100
PLAY_DEPS="$TEST_DEPS" npm run bench:browser -- desktop-results.json
```

The driver launches installed Chrome, serves the HTML on loopback with gzip, configures a 50 Mbps download rate with 20 ms latency and measures the first game frame after boot. It then navigates away and loads again using the same profile to run the five levels. The run is invalid if the second load transfers the full body again, the browser is hidden or the renderer is simulated. The built-in browser launcher cannot impose a network rate, so use a separately controlled network when running manually.

The desktop driver reads the navigation counters after the browser finishes loading, preserving the original ready timestamp. This avoids treating a partial response as a cached visit. The first run recorded 3,188.8 ms to ready and zero encoded bytes when the sample was taken. Its cold-load check remains unverified. The first run measured a cached visit at 221 ms. The blank page sample now skips the first 20 callbacks to avoid including browser startup in the cadence estimate.

With the bundled server, textureCount, textureBytes and textureTransferBytes report the three image requests separately from the navigation. The driver also waits for each image to finish decoding or fail before leaving the cold page. A failed image invalidates the run. The ready timestamp still marks the first interactive editor frame. The warm check requires the image responses to come from cache. Browser timings are independent from the separate Node CPU gates.

The updated JSON includes elapsed timestamps from navigation in bootMs, a list of actions with their button or slider, and up to 40 slow frames per ride with the phase and boarding progress. All slow frames still contribute to the totals. A progress value of 0.15 means 15 percent of the way through boarding. The first ride frame includes the synchronous cost from the start request. The game preloads one upcoming map, shares the panorama lighting between levels and exercises the shadow, water and lighting passes offscreen. Immediate rides and jumps to an unprepared map can still incur setup costs.

The report records actual drawing-buffer sizes, average animation callback cadence, frame percentiles, stalls above 50 ms, CPU rebuilds and application input-to-draw time. FPS is the sample count divided by elapsed time. The frame clock is independent from the capped simulation step. Loading ends at the first animation callback following the initial draw. Input-to-draw ends when drawing commands return. It excludes display scanout. Trusted browser Event Timing data is separate, where supported. The automated test dispatches synthetic clicks. Only real input on hardware can establish user-perceived response.

| Check | Target |
| --- | --- |
| First ready frame | Under 1,500 ms cold and 300 ms cached |
| Mean ride cadence | At least 120 fps desktop or 60 fps phone across all rides and separately for each ride |
| Frame time at p99 | At most 10 ms desktop or 20 ms phone on every ride, with at least 100 frames per ride |
| Input response | Under 50 ms at p95, with a tighter goal under 33 ms for at least 20 actions |
| Rebuild | Under 16 ms at p95, with a tighter goal under 8 ms for at least 15 builds |
| Editor, boarding and ride | No intervals longer than 50 ms in any phase |
| Capable desktop | Up to 3840 × 2160, with actual buffer history recorded |
| Visual review | No cuts, clipping, gaps or visible pop-in |

For visual review, inspect the station approach, drop, gold arch and terrain at speed and while scrubbing. Check for sudden changes in detail and seams at the rail joints. Review a high-DPI run at native resolution. Geometry checks and two still images cannot determine animation quality by themselves.

## DOM and worker regression tests

```sh
PLAY_DEPS="$TEST_DEPS" npm run bench:play -- --warm
PLAY_DEPS="$TEST_DEPS" npm run bench:play -- --mobile
PLAY_DEPS="$TEST_DEPS" npm run bench:play -- --warm --mobile --auto
PLAY_DEPS="$TEST_DEPS" npm run bench:play -- --warm --auto --offscreen
```

These commands run the standalone HTML in a simulated DOM with a 2D canvas, the actual scene objects and a renderer stub. Warm mode executes the bundled browser worker source in a Node worker thread. Mobile mode uses a 375 × 720 viewport. Auto exercises the built-in benchmark controller. Offscreen mode simulates image readiness and render targets, then checks that the game prepared the five final tracks and reused all twelve suggested points. The virtual clock advances in 80 ms increments. Wall-clock costs in that harness include a VM boundary. They must never be treated as hardware FPS, network time or player behaviour.

## First-time player study

Use one fresh browser profile per consenting player. Choose **Start a player session**. No names are required. The observer should stay silent through the first ride. Record whether the player understood the controls without instruction and whether they spontaneously reacted to the change in scale. Let the player decide whether to restart, compete or share. Ask about recommendations after play.

Press **P** in the editor or use **Menu → Study report**. Leave unknown fields blank. Save the JSON with an anonymous participant number. The separate study profile keeps its own progress. A new session in that profile after 30 minutes and within 24 hours suggests a return. Verify that observation before marking the first report. Update that report after the 24-hour window. Never double-count the return as a new participant.

Use at least 20 observed first sessions. Reserve completion at 98%, retention and crash-free checks for a cohort of at least 1,000. Keep an independent count of every session started. A crashed tab cannot export its own report. Record missed sessions separately with their observed outcomes, including a study record with crashed set to true for a confirmed crash. Reconcile this count before accepting any crash-free figure. A copied link is not evidence that the player sent it.

```sh
npm run bench:cohort -- study-reports/*.json
```

Use one report per participant. The aggregator refuses simulated or scripted reports. Missing observations and undersized samples produce null decisions. Time percentiles use observed milestone times from navigation and show missing counts separately. A completion rate uses the whole group.

| Player measure | Target |
| --- | --- |
| First action / Ride initiation | Under 2 s / 5 s |
| First level / all five | Under 25 s / 300 s |
| Understood without explanation / expressed surprise | 100% / 80% |
| First level completion / start second ride / all five complete | 98% / 90% / 65% |
| Replay / attempt to improve rank | 50% / 40% |
| Share / return within 24 h / recommend | 15% / 30% / 85% |
| Crash-free sessions | 99.9% |

No real participant data or background analytics are bundled. These thresholds are release goals. They are not observed player outcomes.
