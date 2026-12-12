// Sample render cadence without running a second animation loop. A single
// dropped frame, tab switch or a pause in a demand-rendered scene is not load.
export function createResolutionController(maxDpr: number) {
  const floor = Math.min(maxDpr, 1.5);
  let dpr = maxDpr;
  let frames = 0;
  let highRefresh = 0;
  let missed = 0;
  let stableWindows = 0;

  return {
    sample(delta: number) {
      if (maxDpr <= floor) return maxDpr;
      if (delta <= 0 || delta > 0.1) {
        frames = highRefresh = missed = stableWindows = 0;
        return dpr;
      }

      frames++;
      if (delta < 1 / 80) highRefresh++;
      if (delta > 1 / 48) missed++;
      if (frames < 60) return dpr;

      // Detect higher refresh rates from the frames actually delivered.
      // Don't penalize a display running steadily at 60 Hz.
      if (highRefresh >= 20) missed = frames - highRefresh;
      if (missed >= 15) {
        dpr = Math.max(floor, dpr - 0.5);
        stableWindows = 0;
      } else if (missed <= 2) {
        if (++stableWindows >= 5) {
          dpr = Math.min(maxDpr, dpr + 0.5);
          stableWindows = 0;
        }
      } else {
        stableWindows = 0;
      }
      frames = highRefresh = missed = 0;
      return dpr;
    },
  };
}
