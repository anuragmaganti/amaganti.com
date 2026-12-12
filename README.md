# [amaganti.com](https://www.amaganti.com)

My portfolio starts with a LiDAR scan of my head. As you scroll, the same points form the section titles, flow around draggable project cards, and come back together above my contact links.

[Live site](https://www.amaganti.com) · [How the renderer works](docs/architecture.md) · [Performance measurements](docs/performance.md)

![Anurag Maganti’s portfolio with a portrait rendered from a point cloud](tests/visual.spec.ts-snapshots/intro-dark-desktop.png)

## Run locally

Use Node.js 24 (see [`.nvmrc`](.nvmrc)) and npm. The scan, fonts, video, and cover art are included. Local development needs no API keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try dragging a project card into a neighbor. On touch screens, pull sideways or hold to pick it up. A vertical swipe scrolls the page. Keyboard users can focus a card and move it with the arrow keys.

## Where to start in the code

| Question                                                 | Entry point                                                                                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| How does scrolling drive a single 3D scene?              | [Section registry](config/sections.ts) and [timeline sampling](lib/scene-timeline.ts)                                              |
| What happens when two cards collide near a screen edge?  | [Card physics](features/floating-projects/physics-world.ts) and [simulation tests](tests/unit/floating-project-simulation.spec.ts) |
| How do HTML cards displace points in 3D?                 | [Screen-to-cloud projection](lib/particle-obstacle-field.ts) and [frame update](lib/particle-scene.ts)                             |
| What runs on devices without WebGL?                      | [CPU simulation](lib/cpu-particles/runtime.ts) and [Canvas 2D fallback](lib/particle-renderer.ts)                                  |
| How do I change a project or add a title to the shelves? | [Content and assets](config/README.md)                                                                                             |

## Verify a change

```sh
npm run test:unit
npx playwright install chromium
npm run check
```

The first command runs the simulation, layout, and asset tests directly in Node. The full check runs formatting, ESLint, TypeScript, unit tests, browser tests, and a production build. Playwright starts its own server on port 3100.

- `npm run test:e2e -- --project=mobile` runs the touch viewport suite.
- `npm run test:e2e -- tests/visual.spec.ts` compares both themes with the committed Chromium screenshots. The reference platform is macOS.
- `npm run benchmark:particles` builds the site and records frame times during a repeatable scroll.
- `npm run build && npm start` serves the production build locally.

[CI](.github/workflows/ci.yml) runs the full check on pull requests and pushes to `main`. Vercel publishes the Next.js app from `main`.
