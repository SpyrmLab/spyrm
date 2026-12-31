# Echo in the lab

On first opening, Echo’s eyes float over the water while the local model list, type, pond and 3D viewer load. Each finished task advances the line below the logo. As soon as WebGL is ready, the live swimmer takes the place of the temporary portrait. Once loading finishes, Echo turns out of the ring and swims a broad curve into the first lap. Pip, Mist, Zip, Drift and Kip emerge in turn and follow the same wake. The first bend takes about 4.6 seconds. You can scroll, steer or start training as the lab appears.

Tab or Escape dismisses the opening. Reduced motion skips the animation and the short hold. A five-second timeout releases the page even if a module stalls.

The water extends behind the navigation bar. Scrolling puts a stronger tint behind the links. Reduce transparency or increase contrast in the system preferences to use solid controls in supporting browsers.

In the [lab](http://127.0.0.1:4937), tap open water to guide Echo. Drag horizontally or vertically to look around the character. The model resumes swimming after a short pause. The expand button opens [the viewer](http://127.0.0.1:4937/#echo). In the manual lab, tapping Echo opens it too.

When the six agents are on screen, hover over a swimmer to find its row. Hover over a name or use the keyboard to focus its row to see a ring around the matching swimmer. The ring is a visual guide. The current task and results come from the agents’ own activity. Click a swimmer or its row to read its log. These controls also work on the read-only site.

Five young swimmers follow Echo through the lab and [Swim mode](http://127.0.0.1:4937/#swim). After about 21 seconds of free swimming, one curves toward the camera as Echo dives back into the group. Each takes the lead for about 11–14 seconds. During each turn Echo follows first, then the other four round the same bends one by one. They stay close when the leader pauses. Echo swims in front between turns. The next pass starts 23–34 seconds after the last one began. The group also plays chase, circles and scatters. During classifier training in the lab, Echo leads a tighter formation past the live panel. The names remain in fixed positions for easy selection. In the full-screen pool, you can still take the lead while training continues.

In Swim mode or the manual lab, tap a young swimmer to choose the leader. Tap that leader again to bring Echo back. In Swim mode or with Echo focused in the lab, use **1** for Pip, who explores near the pointer, **2** for shy Mist, **3** for speedy Zip, **4** for slow-gliding Drift or **5** for Kip, who stays near Echo. Press **0** to recall Echo.

Move the pointer across the water to attract curious swimmers. Click or tap open water to send out a ripple, scatter nearby swimmers and watch them return. Watch the light move across Echo’s back. A wave forms in front of the head, splits around the sides and meets the ripples from the tip of the tail. Waves from a tap travel through the same water. The swimmers drift to the margins when you browse the library. Change Appearance in the header to see the pond in daylight or at night.

Echo periodically visits a visible result or prediction. For a new message it follows the chosen route or pauses with a tilted head when a review is needed. Its callout comes from the current model response or the number of test messages held. In narrow layouts, the callout is omitted when it would cover a control. On [Datasets](http://127.0.0.1:4937/#datasets), [Models](http://127.0.0.1:4937/#models) and [Runs](http://127.0.0.1:4937/#runs), Echo visits illustrations in the visible part of the page. Hover, focus a control or tap the illustration to choose a destination. During a training run, the active method and the mentor stage come from worker events. The swimming behavior is procedural. The classifier and optional local language models keep working while a dialog is open.

As you scroll, all six swimmers get smaller and follow a winding path down the margin. Their movements stay within the space beside the text. They let clicks pass through when visiting an illustration or result. Use **Pause roaming** by the pool to dock Echo and pause the group. Choose **Resume roaming** to let them explore again.

On the other pages, the group swims beside the title. Scroll down to see them follow one another along the edge of the page. The pause button is beside the title. Animation never starts, stops or reports a training job.

The four-corner control next to Settings puts the entire document in full screen when supported. The separate diagonal arrows by the water open the 3D viewer.

## Viewer controls

| Control | Behavior |
| --- | --- |
| [Swim](http://127.0.0.1:4937/#swim) | Explore the pool automatically. Tap open water to choose a destination. Turn Swim off to return to the center. |
| Spin | Start or stop turntable rotation |
| Drag or arrow keys | Turn Echo manually |
| Grid | Show the shader's coordinate grid on the surface |
| Minus and plus | Zoom out or in. The keyboard also accepts minus and plus |
| Reset view or Home | Restore the default pose, magnification and shading |
| PNG | Save the named swimmer’s current pose with a transparent background up to 2048 × 2048. Zooming in tightly can crop the subject |
| Escape | Close the viewer |

The browser and system reduced motion preferences both stop automatic swimming, blinking and water effects. Explicit rotation remains available. Without WebGL 2 the group swims in 2D. If the main 3D context is interrupted, Echo returns to a portrait while the browser restores it. Training, evaluation and prediction remain independent of the renderer.

## How it works

[echo-shape.mjs](../public/echo-shape.mjs) builds one closed surface from Echo’s face to the tip of the tail. The rings start on an ellipsoid and follow cubic splines into the curl. The two eye lenses share geometry. [echo-glass.mjs](../public/echo-glass.mjs) uses one studio light lookup and blends the color along the body. [echo-motion.mjs](../public/echo-motion.mjs) simulates eight spring-driven links in three dimensions at a fixed 480 Hz, then interpolates their poses for display. Echo leads with its head. Each link follows the previous heading with a short delay, and a lateral wave grows from the shoulder to the tip. The curl opens as Echo accelerates and returns as it slows. The shoulder rotates in unit sphere coordinates and the shader restores the original head shape, keeping the eyes in place. Quadratic skin weights and the surface gradient keep reflections continuous along the bend. The lenses stay on the curved face throughout each blink. Without WebGL, a transparent render of the same model takes its place.

[swim.mjs](../public/swim.mjs) uses cubic B-splines to carry speed through the bends of a lap. Echo alternates between two routes in the lab and makes wider turns in the expanded pool. A tap redirects the swimmer along a curved approach that starts with its current velocity. Echo banks into a turn and glides to a stop while the tail finishes its stroke. Echo looks 150 milliseconds along the path to anticipate a turn. The speed and direction of travel control its gaze and the rhythm of its tail. To reverse, Echo turns through a forward-facing pose. The camera leaves room for the extended tail at the default zoom. [observatory.mjs](../public/observatory.mjs) uses the same WebGL 2 renderer for the adult across all four sections and the large viewer. A visible animation follows requestAnimationFrame. The renderer pauses in hidden tabs and behind lab dialogs. It reduces the backing resolution on sustained slow frames.

[water-light.mjs](../public/water-light.mjs) renders moving surface reflections, shafts of light and light on the bottom over the local [day](../public/art/pond-day.png) and [night](../public/art/pond.png) artwork. The renderer projects the head and animated tail tip into the pond. A damped wave equation propagates pressure from both points and from taps in steps of 1/60 second. The simulation alternates between two small textures. A separate pass uses the slope to bend the generated light. Its resolution adjusts to the device and sustained frame times, up to about 4.5 million pixels. The 3D renderer uses the same clock for reflections on the glass.

[school.mjs](../public/school.mjs) records the group’s projected path at distance intervals. Each swimmer steers toward a different point along that path, responding to neighbors, the tail and the pointer. [relay.mjs](../public/relay.mjs) steers the two swimmers along opposite arcs. Each keeps its own tail motion during the pass. A short glide smooths the change in depth when the leader reverses. The school follows the projected head, keeps its last heading at rest and resumes exploring once Echo returns.

[school-view.mjs](../public/school-view.mjs) renders the five models together into a small WebGL 2 canvas. The closest swimmer gets a larger area of the same canvas and all five share a more detailed mesh during the pass. Each instance has its own nine joint transforms and eye controls. If the school’s WebGL context is lost, the same trajectories continue with 2D swimmers until it recovers.

[current-path.mjs](../public/current-path.mjs) calculates a shared route for the margins and secondary pages. The five younger swimmers follow at different delays and briefly explore the surrounding water. [shoal-render.mjs](../public/shoal-render.mjs) draws all six in three instanced calls. On supported browsers [shoal.mjs](../public/shoal.mjs) runs in a worker so the training controls and text editor can respond independently.

[pond-life.mjs](../public/pond-life.mjs) composites the school, drifting particles and bubbles on a transparent 2D canvas up to about 3.15 million pixels. Both layers travel between the lab and viewer, ignore pointer hit tests, and pause in hidden tabs and behind lab dialogs. If the water context is unavailable, the CSS light shafts and 2D ripples stay active. [collection.mjs](../public/collection.mjs) draws marine illustrations as local SVGs. The header selections change UI text and appearance without reloading a run. The eight translation dictionaries in [public/lang](../public/lang) share the same keys and numbered slots. Training examples, class names, some runtime diagnostics and model output may use another language.

## Verification

The local copy of Three.js r184 in [public/vendor](../public/vendor/) uses the bundled [MIT license](../public/vendor/THREE-LICENSE.txt). The viewer needs no CDN or model download. Echo uses 3 draw calls, 2 geometries, 3 materials, 1 texture and 14,496 triangles. The five young swimmers share 3 instanced draw calls, with 18,740 triangles at a distance and 34,080 during a close pass. The separate WebGL 2 water layer draws one triangle for the optics and one per active simulation step.

Run `npm test` to check the mesh budget, independent poses, following and rejoining, mobile viewport changes, projection into the water, pixel budgets, lap continuity, braking, heading reversals, stroke timing, course changes, section links, frame-rate independence, translations, SVG references and release manifest. In a browser, check both themes, automatic and directed swimming, dragging, zoom, spin, grid, transparent export and context loss. For performance measurements, count distinct frames with WebGL draw calls separately from browser animation callbacks. The latter can continue even when the renderer skips work.
