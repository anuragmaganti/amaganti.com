// Project morphs share a regular sheet with interleaved depth bands.
// Follow the nearest samples in the same band one and two rows away.
// Missing links point back to the particle itself, including at row seams.
export const PROJECT_DEPTH_BANDS = 7;
export const NEIGHBOR_STIFFNESS = 24;

export function projectFieldColumns(count: number) {
  return Math.max(18, Math.round(Math.sqrt(count * 1.45)));
}

export function createProjectNeighbors(
  count: number,
  stride = 1,
  capacity = Math.ceil(count / stride),
) {
  const columns = projectFieldColumns(count);
  const neighbors = new Float32Array(capacity * 4);
  const step = PROJECT_DEPTH_BANDS * stride;
  for (let row = 1; row <= 2; row++) {
    const distance = Math.round((row * columns) / step) * step;
    for (let source = 0; source < count; source += stride) {
      const index = source / stride;
      const offset = index * 4 + (row - 1) * 2;
      const y = Math.floor(source / columns);
      const before = source - distance;
      const after = source + distance;
      neighbors[offset] =
        before >= 0 && Math.floor(before / columns) === y - row
          ? before / stride
          : index;
      neighbors[offset + 1] =
        after < count && Math.floor(after / columns) === y + row
          ? after / stride
          : index;
    }
  }
  return neighbors;
}
