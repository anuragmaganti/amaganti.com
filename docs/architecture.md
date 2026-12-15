# From a scroll event to a frame

Next.js prerenders the page content. React Three Fiber mounts a single fixed canvas in the browser. The text, links, project controls, and video are real HTML elements, so hit testing and keyboard focus stay with the browser.

## First load

The HTML includes every section and preloads one [variable font](../app/fonts.ts) for the intro. React loads the [interactive portfolio](../app/page.tsx) separately. The [video poster](../components/project-media.tsx) and metadata load as the project approaches the viewport.

At build time, a [static route](../app/models/face-points.bin/route.ts) selects the same 8,000 XYZ triplets the renderer uses from the full scan. The browser [fetches those points](../hooks/use-point-cloud-source.ts) while the renderer downloads. If the scan arrives late or fails, the canvas can still start with a generated face.

## How a project gets onto the screen

1. [The section registry](../config/sections.ts) inserts one section per project, including a handoff to the next project's particle field. [The page renderer](../components/portfolio-experience.tsx) dispatches on the section type. Each renderer uses the [same section frame](../components/portfolio-section-frame.tsx) for measurement, accessible naming, and snap points.
2. [The timeline hook](../hooks/use-portfolio-timeline.ts) measures section tops relative to the page's scrollable height. A project that needs more vertical space on a short screen therefore gets a longer range. On a touch device that changes width, the hook preserves the user's section and fractional position through the resize.
3. [The sampler](../lib/scene-timeline.ts) finds the two scene phases around the current scroll position. It reuses its output object and searches from the previous phase in either direction. The phase weights divide a section's range, so moving through the timeline never depends on a particular scroll speed.
4. [The particle scene](../lib/particle-scene.ts) applies the camera pose, fits the cloud around the measured intro or contact text, and projects inputs into the resulting 3D coordinate system. Both [GPU](../lib/gpu-particles/runtime.ts) and [CPU](../lib/cpu-particles/runtime.ts) implementations consume the [same frame data](../lib/particle-runtime.ts).

## About and Contact

The [story timeline](../lib/scene-timeline.ts) holds the About heading, then shares a reading interval with the [four paragraphs](../config/content-sections.ts). Each paragraph enters during the second half of its sculpture's transition. The last one clears before the processor moves to the center and becomes Projects. The [scene](../lib/particle-scene.ts) fits the sculpture beside the text on landscape screens and above it on portrait screens.

The first scroll loads the [sculpture module](../lib/sculptures/motion.ts). Each [surface](../lib/sculptures/geometry.ts) assigns a fixed share of points to each part, even as the part moves. A spatial sort pairs nearby points across shapes. The Projects transition preserves even and odd indices separately because the touch CPU renderer samples every second point. The GPU reuses a single floating-point texture for animated poses. The CPU and Canvas fallbacks read the same coordinates directly.

The [contact controls](../components/outro-section.tsx) select a target on hover, keyboard focus or a tap on the portrait. Each change captures the current particle coordinates and velocity so an interrupted morph can turn toward the new target. The layout still measures the original portrait to keep the links in place. Reduced motion freezes the sculptures and switches contact poses immediately.

## Project cards on a narrow screen

The three cards have independent bodies. [Layout](../features/floating-projects/layout.ts) reserves enough room for their tilt before a drag begins. If the stack cannot fit, the section grows with the page.

[Gesture handling](../features/floating-projects/card-gestures.ts) distinguishes a scroll from a drag before taking control of touch movement. A tap on a link follows it. The video retains its native controls.

The [physics solver](../features/floating-projects/physics-world.ts) bounds each move by the space available to the cards it would push. A card against a wall can stay still until space opens up or the drag reverses. [The frame renderer](../features/floating-projects/frame-renderer.ts) writes the resulting transforms and publishes the same positions and velocities as particle obstacles.

## Keeping the scene responsive

- The [scheduler](../lib/scene-frame-scheduler.ts) updates card positions before requesting a particle frame. The canvas uses demand rendering. Active motion requests further frames until it settles.
- A card's center and edge midpoints are projected once per frame. The particle loop uses those local axes and extents to compute pressure, side flow, and the wake behind a moving card.
- Nearby particles use offsets from the previous simulation step. Reading partially updated neighbors would make waves travel differently depending on iteration order.
- The GPU keeps its velocity and displacement buffers in textures. The CPU uses typed arrays and a [shared spring integrator](../lib/cpu-particles/spring.ts). The implementations share [parameters](../lib/particle-parameters.ts) but integrate forces differently.
- [Resolution control](../lib/scene-resolution.ts) caps the drawing buffer by pixel budget. Sustained slow frames lower the pixel ratio. Recovery takes several stable windows so a single fast frame cannot cause oscillation.

## Debugging

Inspect the canvas for `data-particle-backend` and `data-particle-count`. The automatic choice is GPU computation when supported, CPU simulation with WebGL drawing on limited hardware, or CPU simulation with Canvas 2D drawing when WebGL is unavailable.

In development, `window.__portfolioSceneDiagnostics` exposes the last sampled progress, phase keys, obstacle strengths, pointer presence, and ripple count. The browser tests use those values to wait for a specific scene state. See [the test helpers](../tests/helpers.ts) and [renderer tests](../tests/particle-scene.spec.ts).
