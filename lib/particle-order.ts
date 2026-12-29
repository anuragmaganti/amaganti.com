// Give each pose a stable, independent permutation. Swapping within each
// parity preserves the exact subset drawn at half density on touch devices.
export function createParticleOffsets(count: number, seed: number) {
  const offsets = new Uint32Array(count);
  // Inside-out Fisher-Yates, leaving any final unpaired point in place.
  if (count % 2) offsets[count - 1] = (count - 1) * 3;
  for (let i = 0; i < count - (count % 2); i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = 2 * Math.floor((seed / 4294967296) * ((i >> 1) + 1)) + (i & 1);
    offsets[i] = offsets[j];
    offsets[j] = 3 * i;
  }
  return offsets;
}
