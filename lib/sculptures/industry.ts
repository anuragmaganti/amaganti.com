import { type Sculpt, type Point, tau } from "./geometry";
const { sin, cos, atan2, acos, hypot } = Math;
const nodes: Point[] = Array.from({ length: 18 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 18,
    r = 0.84 * Math.sqrt(1 - y * y);
  return [cos(i * 2.4) * r, 0.84 * y, sin(i * 2.4) * r];
});
export const network: Sculpt = (s, t) => {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    s.ball(a, i % 4 === 0 ? 0.084 : 0.052, 155);
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      if (hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.89) continue;
      s.beam(a, b, 88, 0.006);
      const k = (t * 0.38 + i * 0.31 + j * 0.19) % 1;
      s.ball(
        [
          a[0] + (b[0] - a[0]) * k,
          a[1] + (b[1] - a[1]) * k,
          a[2] + (b[2] - a[2]) * k,
        ],
        0.019,
        28,
      );
    }
  }
  s.rotate(0.62 * sin(t * 0.28), 0.22 * sin(t * 0.26));
};

export const pump: Sculpt = (s, t) => {
  // Four-bar linkage. Intersect the pitman and walking beam circles so
  // both links maintain their length for a complete crank revolution.
  const a = t * 1.35,
    cx = -0.51 + 0.146 * cos(a),
    cy = -0.31 + 0.146 * sin(a);
  const dx = cx - 0.05,
    dy = cy - 0.4,
    d = hypot(dx, dy),
    beam = 0.56,
    rod = 0.71;
  const theta =
    atan2(dy, dx) -
    acos((d * d + beam * beam - rod * rod) / (2 * d * beam)) +
    Math.PI;
  const at = (x: number, y: number, z: number): Point => [
    0.05 + x * cos(theta) - y * sin(theta),
    0.4 + x * sin(theta) + y * cos(theta),
    z,
  ];
  for (const side of [-1, 1]) {
    const z = 0.13 * side;
    s.beam([-0.92, -0.65, z], [0.97, -0.65, z], 340, 0.022);
    s.beam([-0.25, -0.64, z], [0.05, 0.4, z], 245, 0.019);
    s.beam([0.36, -0.64, z], [0.05, 0.4, z], 245, 0.019);
    for (const y of [-0.39, -0.09, 0.19]) {
      const w = (0.4 - y) * 0.29;
      s.beam([0.05 - w, y, z], [0.05 + w, y, z], 70);
    }
    s.beam([-0.66, -0.64, z], [-0.51, -0.31, z], 120, 0.03);
    s.beam([-0.39, -0.64, z], [-0.51, -0.31, z], 120, 0.03);
    s.beam([-0.51, -0.31, z], [cx, cy, z], 110, 0.025);
    s.ball([-0.51 - 0.13 * cos(a), -0.31 - 0.13 * sin(a), z], 0.089, 250);
    s.beam([cx, cy, z], at(-beam, 0, z), 170, 0.014);
    s.ball(at(-beam, 0, z), 0.037, 85);
    s.ball([0.05, 0.4, z], 0.055, 100);
    for (const y of [-0.039, 0.039]) {
      s.beam(at(-0.62, y, z), at(0.76, y, z), 300, 0.014);
    }
    s.sample(640, (u, v) => {
      const angle = (u - 0.58) * 0.78,
        r = 0.84 - (0.12 + 0.11 * sin(u * Math.PI)) * v;
      const x = angle + theta;
      s.put(0.05 + r * cos(x), 0.4 + r * sin(x), z);
    });
    s.beam([0.89, 0.4, z], [0.89, -0.19 + 0.84 * theta, 0], 110, 0.006);
    for (const x of [-0.25, 0.36, 0.89, -0.92]) {
      s.beam([x, -0.65, z], [x, -0.65, -z], 55);
    }
  }
  s.beam([0.89, -0.19 + 0.84 * theta, 0], [0.89, -0.55, 0], 120, 0.014);
  s.beam([0.89, -0.65, 0], [0.89, -0.44, 0], 155, 0.052);
  s.beam([0.05, 0.4, -0.17], [0.05, 0.4, 0.17], 85, 0.03);
  s.rotate(-0.36 + 0.09 * sin(t * 0.44), 0.14);
};

export const chip: Sculpt = (s, t) => {
  // Raised package and die, surrounded by traces with travelling charge.
  for (let side = 0; side < 4; side++) {
    const a = (side * tau) / 4,
      c = cos(a),
      b = sin(a);
    const at = (x: number, y: number, z: number): Point => [
      x * c - y * b,
      x * b + y * c,
      z,
    ];
    for (const [r, z] of [
      [0.44, 0.05],
      [0.44, 0.14],
      [0.34, 0.15],
      [0.27, 0.19],
    ]) {
      s.beam(at(-r, r, z), at(r, r, z), 172, 0.009);
    }
    for (let i = -7; i <= 7; i++) {
      const x = i * 0.054,
        y = 0.52 + 0.016 * (7 - Math.abs(i)),
        end = 0.79 + 0.13 * cos(i * 9 + side);
      s.beam(at(x, 0.44, 0.08), at(x, y, 0), 32, 0.009);
      s.beam(at(x, y, 0), at(1.52 * x, y + Math.abs(x) * 0.45, 0), 20, 0.004);
      s.beam(
        at(1.52 * x, y + Math.abs(x) * 0.45, 0),
        at(1.52 * x, end, 0),
        32,
        0.005,
      );
      s.ball(at(1.52 * x, end, 0), 0.015, 15);
      const k = 1 - ((t * 0.67 + i * 0.17 + side * 0.28 + 3) % 1);
      const turn = y + Math.abs(x) * 0.45;
      s.ball(
        at(
          x * (1 + 0.52 * Math.min(1, Math.max(0, (k - 0.33) * 3))),
          k < 1 / 3
            ? 0.44 + (y - 0.44) * k * 3
            : k < 2 / 3
              ? y + (turn - y) * (3 * k - 1)
              : turn + (end - turn) * (3 * k - 2),
          0.08 * Math.max(0, 1 - 3 * k),
        ),
        0.012,
        17,
      );
    }
  }
  s.sample(1300, (u, v) => s.put((u - 0.5) * 0.54, (v - 0.5) * 0.54, 0.19));
  s.rotate(
    -0.24 + 0.1 * sin(t * 0.32),
    -0.55 + 0.11 * sin(t * 0.51),
    0.44 + 0.07 * sin(t * 0.3),
  );
};
