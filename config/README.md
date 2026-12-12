# Content and assets

| File                                       | What it controls                                                     |
| ------------------------------------------ | -------------------------------------------------------------------- |
| [site.ts](site.ts)                         | Metadata, intro text, contact links, and social preview              |
| [content-sections.ts](content-sections.ts) | About paragraphs, inline links, and reveal timing                    |
| [projects.ts](projects.ts)                 | Project copy, links, artwork, order, card layout, and particle field |
| [skills.ts](skills.ts)                     | Primary skills and the curved technology track                       |
| [media-shelves.ts](media-shelves.ts)       | Shelf order and sorting                                              |
| [visual.ts](visual.ts)                     | Default theme, point budget, scan orientation, and particle titles   |
| [scene-presets.ts](scene-presets.ts)       | Camera and cloud poses                                               |
| [sections.ts](sections.ts)                 | Section order, snap positions, and scene transitions                 |

## Change a project

Keep each slug unique and stable. Adding an entry to `projects` also creates a section and its transition to the following project. Keep at least one project.

Place screenshots and video posters under [public/projects](../public/projects). Supply intrinsic dimensions and alt text. For video projects the screenshot doubles as the fallback if playback fails. Pick a [card layout](../features/floating-projects/config.ts) and a [particle field](../lib/project-field-presets.ts). A new field needs both a geometry preset and a matching camera pose in `projectScenePresets`.

## Update the shelves

Edit [books](media/books.ts), [movies](media/movies.ts), or [TV shows](media/tv-shows.ts). The sort modes are `oldest-first`, `newest-first`, `alphabetical`, and `manual`. Manual mode preserves the array order.

Run `npm run media:sync` after adding or removing an entry or changing an artwork source. The script downloads the catalog and creates content-hashed WebP files in three sizes. It publishes the manifest after writing the covers and removes obsolete generated files. Commit the catalog changes, [manifest](media/artwork-manifest.json), and [local covers](../public/media-shelves) together.

## Add a section

Define its renderer and weighted scene beats in [sections.ts](sections.ts). A beatless section holds the previous scene. A new renderer type also requires a case in [PortfolioSectionRenderer](../components/portfolio-experience.tsx). Use [PortfolioSectionFrame](../components/portfolio-section-frame.tsx) for the enclosing element and keep a real heading in the DOM for particle titles.

## Replace the scan

```sh
npm run point-cloud:convert -- path/to/scan.ply assets/face-points.bin
```

The binary format is headerless little-endian XYZ triplets of 32-bit floats. A point occupies 12 bytes. The [static route](../app/models/face-points.bin/route.ts) samples the full scan at build time using `density.maxPoints`. The browser applies X, Y, and Z rotations in radians and normalizes the result. Adjust the orientation in `particleVisualConfig.headAsset`. The renderer handles viewport fitting.

Run `npm run test:unit` to check assets and geometry. Review both themes before updating any [visual baselines](../tests/visual.spec.ts-snapshots) with `npm run test:e2e:update`.
