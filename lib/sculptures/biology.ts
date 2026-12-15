import { type Surface, type Sculpt, tau } from "./geometry";
const { sin, cos, sqrt } = Math;

function helix(s: Surface, time: number, scale: number) {
  for (const side of [-1, 1]) {
    s.sample(scale * 1900, (t, u, v) => {
      const a = t * tau * 1.85 + time * 0.65;
      const radius = side * 0.286 + 0.048 * cos(u * tau);
      s.put(
        scale * (radius * cos(a) + 0.012 * (v - 0.5)),
        scale * ((t - 0.5) * 1.43 + 0.034 * sin(u * tau)),
        scale * radius * sin(a),
      );
    });
  }
  for (let i = 1; i < 37; i++) {
    const t = i / 37,
      a = t * tau * 1.85 + time * 0.65,
      y = scale * (t - 0.5) * 1.43,
      x = scale * 0.286 * cos(a),
      z = scale * 0.286 * sin(a);
    s.beam([-x, y, -z], [x, y, z], scale * 60, scale * 0.012);
  }
}
export const dna: Sculpt = (s, t) => {
  s.rigid(() => helix(s, 0, 1));
  s.rotate(-t * 0.65, 0.13, -0.44);
};

export const cell: Sculpt = (s, t) => {
  // A translucent, undulating membrane around a denser nuclear envelope.
  for (const layer of [1, 0.43]) {
    s.sample(layer === 1 ? 5100 : 990, (u, v, w) => {
      const h = u * 2 - 1,
        phi = tau * v,
        r = sqrt(1 - h * h),
        x = r * cos(phi),
        z = r * sin(phi);
      const ripple = sin(14 * h - t * 2.1);
      const d =
        layer *
        (0.82 +
          0.034 * sin(4 * phi + t * 0.48) * r +
          0.04 * sin(5 * h + 2 * x + t * 0.67) +
          0.018 * ripple +
          0.023 * w);
      s.put(x * d, h * d * 0.96, z * d);
    });
  }
  helix(s, t, 0.37);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + t * 0.13,
      r = 0.53 + 0.09 * sin(i * 7 + t * 0.35);
    const x = cos(a) * r,
      y = sin(a) * r,
      z = 0.25 * sin(a * 4);
    s.sample(95, (u, v) => {
      const angle = u * tau,
        rad = 0.037 + 0.011 * cos(7 * angle);
      s.put(
        x + cos(a) * rad * cos(angle) - sin(a) * 0.09 * sin(angle),
        y + sin(a) * rad * cos(angle) + cos(a) * 0.09 * sin(angle),
        z + 0.038 * sin(v * tau),
      );
    });
  }
  s.rotate(0.34 * sin(t * 0.31), 0.16 * cos(t * 0.28), -0.33);
};
