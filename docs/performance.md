# Measuring scroll performance

Run `npm run benchmark:particles` after installing Chromium. The command builds the production app, starts it on port 3210, and scrolls from the first project to Skills. It writes a JSON report to the system temporary directory and prints its path.

Each profile runs three times. The report includes per-run timings, median results, the active particle backend, point count, and initial and final drawing-buffer dimensions.

| Profile       | Viewport   | Pixel ratio | CPU throttle |
| ------------- | ---------- | ----------: | -----------: |
| Desktop       | 1440 × 900 |           2 |           1× |
| Mobile stress | 430 × 932  |           3 |           4× |

## Comparing changes

Use the same browser, hardware, power settings, and viewport profiles for both runs. Check the selected backend and drawing-buffer dimensions before comparing the numbers. A frame-rate gain from a smaller buffer has a different cost from one achieved at full resolution.

```sh
PARTICLE_BENCHMARK_LABEL=before npm run benchmark:particles
# Apply the change, then run the same scenario.
PARTICLE_BENCHMARK_LABEL=after npm run benchmark:particles
```

- Look at the 95th-percentile frame interval and the counts over 20 and 33 ms. Average FPS can hide a hitch.
- Compare main-thread script and layout time separately. The renderer and DOM measurement code have different costs.
- Headless Chromium can cap the frame rate. Set `PARTICLE_BENCHMARK_HEADLESS=false` to measure in a window. Use a physical device to assess touch latency or high-refresh Safari scrolling.

| Environment variable                 | Purpose                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| `PARTICLE_BENCHMARK_BACKEND`         | Select `auto`, `cpu`, or `gpu`. Check the reported backend for capability fallbacks. |
| `PARTICLE_BENCHMARK_BROWSER_CHANNEL` | Use an installed browser such as `chrome` instead of bundled Chromium.               |
| `PARTICLE_BENCHMARK_RUNS`            | Change the number of runs per profile.                                               |
| `PARTICLE_BENCHMARK_DURATION_MS`     | Change the duration of each scroll. The default is 8,000 ms.                         |
| `PARTICLE_BENCHMARK_URL`             | Exercise an existing deployment instead of starting a local server.                  |
| `PARTICLE_BENCHMARK_OUTPUT`          | Set the JSON report path.                                                            |

## A tradeoff from the GPU migration

On July 26, 2026, the production site was measured before and after [the GPU migration](https://github.com/anuragmaganti/amaganti.com/commit/9fd1945). These historical medians cover three eight-second traversals in Chrome 150 on an Apple M5 Pro. They show why this project measures initial load and scroll performance separately.

| Metric                             | CPU simulation | GPU simulation |
| ---------------------------------- | -------------: | -------------: |
| Desktop frame rate                 |     119.37 FPS |     120.13 FPS |
| Desktop scripting time             |    2,707.84 ms |    1,151.03 ms |
| Emulated mobile frame rate         |      78.26 FPS |     116.89 FPS |
| Emulated mobile p95 frame interval |        17.6 ms |         9.3 ms |
| Emulated mobile frames over 20 ms  |             20 |              2 |

On the same release, the median Lighthouse mobile performance score fell from 87 to 80. Largest Contentful Paint rose from 4.01 to 5.36 seconds. Lighthouse identified the animated intro name as the largest element. The scroll benchmark starts after the page has loaded, so it cannot detect that regression.
