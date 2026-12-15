import { type Point, type Sculpt, tau } from "./geometry";
const { sin, cos } = Math;
export const git: Sculpt = (s, t) => {
  for (const [x, y] of [
    [-0.34, 0.51],
    [-0.34, -0.51],
    [0.34, 0.36],
  ]) {
    s.sample(1400, (u, v, w) => {
      const a = tau * u,
        r = 0.143 + 0.038 * cos(v * tau);
      s.put(x + r * cos(a), y + r * sin(a), 0.04 * sin(v * tau) + 0.007 * w);
    });
  }
  s.beam([-0.34, -0.37, 0], [-0.34, 0.37, 0], 1000, 0.032);
  const route = (k: number): Point => [
    -0.34 + 0.68 * (1 - (1 - k) ** 3),
    -0.35 + 0.56 * k * k,
    0.09 * sin(Math.PI * k),
  ];
  s.sample(1400, (u, v, w) => {
    const a = tau * v;
    s.put(
      -0.34 + 0.68 * (1 - (1 - u) ** 3) + 0.033 * cos(a),
      -0.35 + 0.56 * u * u + 0.033 * sin(a),
      0.09 * sin(Math.PI * u) + 0.035 * (2 * w - 1),
    );
  });
  s.ball(route((t * 0.47) % 1), 0.064, 300);
  s.rotate(0.36 * sin(t * 0.74), 0.16 * cos(t * 0.62));
};

export const linkedin: Sculpt = (s, t, x, y) => {
  s.rigid(() => {
    // Extruded lowercase “in” with open counters and a circular dot.
    function stem(cx: number, cy: number, w: number, h: number) {
      s.sample(w * h * 12500, (u, v, d) =>
        s.put(cx + (u - 0.5) * w, cy + (v - 0.5) * h, d > 0.5 ? 0.09 : -0.09),
      );
      for (const sign of [-1, 1]) {
        s.sample(310, (u, v) =>
          s.put(cx + w * 0.5 * sign, cy + (u - 0.5) * h, (v - 0.5) * 0.18),
        );
        s.sample(125, (u, v) =>
          s.put(cx + (u - 0.5) * w, cy + h * 0.5 * sign, (v - 0.5) * 0.18),
        );
      }
    }
    stem(-0.43, -0.17, 0.23, 0.78);
    stem(-0.066, -0.17, 0.23, 0.78);
    stem(0.432, -0.235, 0.23, 0.65);
    s.sample(970, (u, v, w) => {
      const a = u * tau,
        r = 0.133 * Math.sqrt(v);
      s.put(-0.43 + r * cos(a), 0.443 + r * sin(a), 0.18 * (w - 0.5));
    });
    s.sample(1690, (u, v, w) => {
      const a = u * Math.PI,
        r = 0.135 + 0.23 * v;
      s.put(0.183 + r * cos(a), 0.07 + r * sin(a) * 0.476, 0.18 * (w - 0.5));
    });
  });
  s.rotate(-0.22 + x * 0.36 + 0.09 * sin(t * 0.8), -0.06 - y * 0.18);
};
export const plane: Sculpt = (s, t, x, y) => {
  s.rigid(() => {
    const tip: Point = [0.88, 0.37, 0],
      keel: Point = [-0.34, -0.49, 0];
    for (const sign of [-1, 1]) {
      const wing: Point = [-0.72, -0.16, sign * 0.58],
        fold: Point = [-0.43, -0.26, sign * 0.06];
      s.triangle(tip, wing, fold, 1780);
      s.triangle(tip, fold, keel, 810);
      for (const p of [wing, fold, keel]) s.beam(tip, p, 260, 0.006);
      s.beam(wing, fold, 165, 0.005);
      s.beam(fold, keel, 90, 0.006);
    }
  });
  s.rotate(
    -0.29 + 0.14 * x,
    0.88 + 0.14 * sin(t * 1.2) + 0.18 * y,
    0.09 + 0.09 * sin(t * 0.95),
    0.044 * sin(t * 1.75),
  );
};
