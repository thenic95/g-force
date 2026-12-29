# G-FORCE · Alpine Valley

Open **dist/index.html** directly in a modern desktop browser with WebGL 2 and hardware acceleration. The standalone game includes the engine, graphics, interface and sound effects. No installation or internet connection is needed to play.

## Your first ride

Tap **+** and then **Ride**. The first drop takes you to the link you just built. The ride ends just past the green connector. Choose **Next** to keep playing, **Full lap** to ride all the way back to the station or **Leaderboard** to post your score. A personal best saves automatically on this device when browser storage is available.

## Five levels

| Level | What to do | Guided ride | Budget | Peak load limit |
| --- | --- | ---: | ---: | ---: |
| 1 · First Link | Tap the marker to join the rails | 13 s | €40,000 | 8 G |
| 2 · Rock Hop | Raise the track with one slider | 14 s | €40,000 | 8 G |
| 3 · Split Ridge | Find a route around or over the ridge | 15 s | €40,000 | 8 G |
| 4 · The Narrows | Weave between rock towers and reach the gold arch | 18 s | €40,000 | 7 G |
| 5 · High Divide | Cross the saddle and arch within a tighter budget | 30 s | €34,000 | 7 G |

Times are rounded from the suggested routes at normal speed, with Rock Hop at 24 m. Allow another 3.85 s for boarding. Every score uses the entire lap, including the return to the station.

From level 3, tap to add points from blue to green. Set **Next height** before placing each point. The blue curve previews your next piece. The dashed line shows where the track would connect to green. Red sections hit rock. Choose **Undo** to try again, or **Hint** to get one suggested point at a time. Tap a suggested point to use its height. On the last two levels you can tap the gold arch to snap to it. A check mark confirms the preview passes within 8 m of its centre.

Press **Ride** or tap green when the design qualifies. You can also use **Menu → Finish drawing and edit points** to adjust an unfinished route in the full editor on levels 3–5. After a ride, **Edit track** opens those controls on every level. The pencil lets you redraw the gap.

Tap the level name to jump to any of the five maps. Each keeps its own draft and finished track. **Free build** opens the original lake for unranked play. Older layouts from retired challenges open there. They are ineligible for the five rankings.

The simulation samples the curved track and its outer edges against the higher of the stepped model, the detailed ride surface and the lake. It checks the space for a banked car as well. The minimum clearance is 2 m. The preview, the ride and the score verifier use the same height data.

## Miniature and full scale

The miniature sits on a dark measuring board, with layered contour cuts and a resin lake. When you choose **Ride**, one camera moves from your exact editor angle toward the station. A change in scale spreads from the track across the landscape. The camera floats over the train, slips under the lights and settles into the front row at the launch speed. The 3.85-second boarding sequence is outside the scored lap.

Drag in the front seat to look around. Release to centre the view. Lateral load, compression and distance along the rails affect the seat motion. The renderer uses depth for contact shadows, focus and a short motion blur that excludes the nose of the car. Enabling reduced motion in the operating system before loading the game skips boarding and disables the extra camera movement and motion blur.

Stereo sound follows the waterfall relative to the camera. The two wheel sets cross the same rail joints that are visible in the model. The lift, brakes, launch and wind have separate sound layers. Headphones make it easier to follow the waterfall as the track turns.

The ride uses a separate polished strip around the crown of each rail, shaped crossmembers, concrete footings and flanged supports. The moving train on the viaduct, cable cars, falling water and lake ripples run on the replay clock. Textures on cliffs project in world metres. The lake mixes the reflected scene with depth, wave and shoreline information. Trees are culled around the edited route.

Older layouts keep their original support pricing. The new headland and islands affect clearance, so a route that ran through those areas may need adjusting. The game checks it when you load it.

## Controls

| In the editor | Action |
| --- | --- |
| Click a white dot or a section of track | Select a point and edit its outgoing section |
| Drag a white dot | Move it across the lake at constant height |
| Drag cyan arrows, or Shift-drag a dot | Change the height |
| Bank | Adjust the lean of the rails |
| Click a point and open its element list | Choose a helix, roll or launch |
| Split track | Add a point between the selection and the next point |
| Drag the background | Orbit around the model |
| Scroll or pinch | Zoom |
| Right-drag or Shift-drag the background | Pan |
| F | Reset the camera |
| Cmd/Ctrl Z and Shift Cmd/Ctrl Z | Undo and redo |
| Score or budget | Inspect issues, toggle the force map or expand score details |
| Trophy | View the rankings for this challenge |
| Menu → Share or record | Copy or open a layout, or record a clip where supported |
| Menu next to G-FORCE | Reset the view, change layout or see controls |

| During a ride | Action |
| --- | --- |
| Space | Pause or resume |
| C | Cycle front seat, chase and drone cameras |
| Drag in the front seat | Look around, then release to centre |
| H | Toggle the interface. Tap to bring the controls back |
| M | Toggle ride sound |
| Drag the timeline | Scrub through the ride |
| Pause then press 1× | Cycle playback through 1×, 2× and 4× |
| Esc | Exit without finishing |

In ride analysis, click the graph to pause at that moment. Click **Find peak load** to select the corresponding section. Red rails in the force map indicate more than 6 G. Each challenge has its own qualifying limit. Blue indicates a low vertical load. Purple marks track the train did not reach.

## Scoring and challenges

Each of the five levels has its own leaderboard. The simulation tests the entire circuit and checks budget, clearance, stall, force limit, both connectors and any gold arch. Free build lets you experiment without a ranking.

The score adds eight components, up to 10,000 points.

| Category | Maximum | What helps |
| --- | ---: | --- |
| Airtime | 2,000 | More seconds below 0.41 vertical G while upright and moving |
| Speed | 1,500 | Higher top speed |
| Drops | 1,500 | A steeper descent |
| Inversions | 1,500 | Loops, rolls and variety |
| Proximity | 1,000 | Fast track close to the surface |
| Smoothness | 1,000 | Less change in vertical load and lower peak side load |
| Economy | 1,000 | Shorter track, lower supports and fewer powered pieces |
| Precision | 500 | Closer passes through the gate centres |

The equations are in src/engine.js. This is a game physics model with a point-mass train, drag, rolling resistance and powered sections. It does not evaluate the safety of a real ride.

## Share a build

The offline version copies a short layout code. Send it along with the HTML file. While building a gap, choose **Menu → Open a layout** to preview a code. Once connected, open **Menu → Share or record** to copy or import a layout. When served over HTTP, the same button copies a link with the layout in the URL fragment. Opening a shared link preserves the previous local draft until you choose to keep the shared design.

**Menu → Share or record → Record test ride** is available in browsers that expose canvas video capture and MediaRecorder. A recording follows the full lap. It uses only the game canvas, with no microphone, audio or controls. Finish the ride or exit to save the silent video. Save the clip before reloading or making another recording. Video encoding and performance depend on the browser and device.

## Performance tests

For three desktop runs on the project Mac, double-click **Run 3 Chrome Benchmarks.command** and keep Chrome in front. Open **dist/results.html** and select **Player study** to start a first-time session or review multiple observer exports together. Use a fresh browser profile for each participant. The scorecard reads local files and makes no uploads.

Open **dist/results.html** for CPU and Chrome results. Select a desktop benchmark JSON there to compare another run locally. **dist/benchmark.html** runs all five levels directly on the current device or starts a separate first-time player study. See [the test guide](benchmarks/README.md) for reproduction steps, measurement boundaries and the raw data. The standalone version embeds all three full-resolution WebP textures. The supplied HTTP server lets the editor start independently and caches each ride texture by content. First-frame time, image readiness and total transferred bytes are separate measurements.

## Measurements

Open ride analysis, expand **Score breakdown and data** and select **Export ride data** for JSON. This contains the layout, challenge key, cost, score components, terrain clearance on all five maps, issues and a trace sampled at 30 Hz. Distances are metres, trace speeds are metres per second, summary top speed is km/h and loads are in G. The simulation integrates at 120 Hz independently of the browser frame rate.

The export includes the number of levels completed, edit count, ride starts, time to first edit and test, best qualifying result, latest rebuild time and median and 95th-percentile frame times during the latest ride. Frame times use browser animation callbacks. The rebuild timer covers geometry generation and simulation on the CPU. The report stays local.

The original valley starter is about 911 m long. The simulator completes it in about 55.2 s, with a top speed of 121 km/h, 5.28 G peak load and about 3.17 s of airtime.

## Optional shared leaderboard and development

The HTML file alone keeps drafts and personal bests in browser storage when available. Moving the file or changing browsers may give you separate storage. Use Share to keep a portable copy. Built-in rivals are real simulated layouts and carry a Rival label.

To use a shared board, run **node dist/server.mjs** from this directory with Node.js 26. The prebuilt server includes its dependencies. Use the commands below to rebuild from source and run the test suite.

```sh
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:19485/ in each browser on the same machine. The server stores submissions in .data/scores.sqlite. Use Ctrl C to stop it. HOST and PORT can change the default binding. The prebuilt HTML is ready without rebuilding.

The server checks submitted track data by running the same simulator and keeps the best score per challenge and display name. Players on one server can view and remix submitted tracks. Display names have no authentication. A public prize competition would need account ownership and abuse controls. The default configuration is for local play.

## Project guide

- src/landforms.js defines each map and the two terrain grids used for clearance.
- src/engine.js handles geometry, simulation, scoring, challenges and share codes.
- src/optics.js handles the two scales, the depth buffers, light scattering, lens effects and the final colour pass.
- src/sounds.js and src/spacing.js synchronise the mechanical sounds with the track.
- src/scene.js, src/mesh.js and src/finishes.js build the camera frames, station, track, train and surface finishes.
- src/alpine.js, src/topography.js, src/lake.js and src/forest.js build the landscape and animate the valley.
- src/visibility.js selects terrain and rail triangles independently for the rider and the reflected scene.
- src/contours.js, src/basin.js, src/bake.js, src/bake-worker.js and src/prep.js prepare the next miniature and its full-scale landscape in the background.
- src/opening.js prepares the terrain contacts, next editor and slider positions.
- src/metrics.js and src/trial.js record timings and run the local benchmark.
- src/app.js runs the editor, replays, charts, local storage, recording and rankings.
- src/scores.js and server.mjs recalculate scores and persist shared personal bests.
- tests covers the simulator, geometry, ranking service, HTTP handlers and SQLite persistence.
- PROMPTS.md includes design notes and the prompts for the three generated environment textures.

Three.js and its Water add-on are bundled into the standalone game with the Three.js MIT licence included in the HTML. The sky, rock and spruce textures came from image generation. Rails, train, water, track supports, valley topography and buildings are created in code. The wind and wheel sound effects use Web Audio.
