# [amaganti.com](https://www.amaganti.com)

My portfolio starts with a LiDAR scan of my head. As you scroll, the same points form the section titles, flow around draggable project cards, and come back together above my contact links.

[Live site](https://www.amaganti.com) · [How the renderer works](docs/architecture.md) · [Performance measurements](docs/performance.md)

![Anurag Maganti’s portfolio with a portrait rendered from a point cloud](docs/portfolio.png)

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

Run `npm run check` for formatting, ESLint, TypeScript, and the Node tests. Use `npm test` for just the tests. Neither command needs a browser.

For changes to the UI or renderer, run the [browser tests](tests/browser) against a fresh production build on port 3100.

```sh
npx playwright install --only-shell chromium  # once per Playwright version
npm run test:e2e
```

- `npm run test:e2e -- mobile` runs only the touch and rotation tests.
- `npm run benchmark:particles` measures frame times during a repeatable scroll.
- `npm run build && npm start` serves the production build for manual review.

## CI and deployment

- [GitHub Actions](.github/workflows/ci.yml) runs `npm run check` on pull requests and pushes to `main`, skipping documentation-only changes. Choose **Actions → CI → Run workflow** to include the production build and Chromium tests.
- Vercel builds previews and publishes `main` independently of GitHub Actions. The [build filter](scripts/ignore-build.sh) compares against the last successful deployment on the branch and skips changes confined to docs, tests, Playwright config, or GitHub files. If the comparison is unavailable, Vercel builds.
