import { chapterSpan, handoff, storyStart } from "@/config/content-sections";
import type { outroLinks } from "@/config/site";
import { lerp, smoothstep01 } from "@/lib/math";
import type { ParticleModel } from "@/lib/particle-runtime";
import { cell, dna } from "./biology";
import { git, linkedin, plane } from "./contact";
import { Surface, type Sculpt } from "./geometry";
import { chip, network, pump } from "./industry";

export type ContactId = (typeof outroLinks)[number]["id"];
const contacts = { github: git, linkedin, email: plane, publication: dna };
const chapters = [cell, network, pump, chip];

// Sort once along a 2D Morton curve. Pack the source index into the low
// bits so the native typed-array sort needs no comparator or object keys.
function spatialOrder(points: Float32Array) {
  const order = new Uint32Array(points.length / 3);
  function spread(n: number) {
    let v = Math.max(0, Math.min(255, 128 + 105 * n)) | 0;
    v = (v | (v << 4)) & 0x0f0f;
    v = (v | (v << 2)) & 0x3333;
    return (v | (v << 1)) & 0x5555;
  }
  for (let i = 0; i < order.length; i++) {
    order[i] =
      ((spread(points[i * 3]) | (spread(points[i * 3 + 1]) << 1)) << 16) | i;
  }
  order.sort();
  for (let i = 0; i < order.length; i++) order[i] = (order[i] & 65535) * 3;
  return order;
}

// Each surface owns a fixed particle correspondence, including during motion.
function prepare(draw: Sculpt, reference: Uint32Array) {
  const surface = new Surface(reference.length);
  function render(t: number, x: number, y: number) {
    surface.reset();
    draw(surface, t, x, y);
  }
  render(0, 0, 0);
  render(0, 0, 0);
  const order = spatialOrder(surface.points),
    map = new Uint32Array(order.length);
  for (let i = 0; i < order.length; i++) map[reference[i] / 3] = order[i];
  const points = new Float32Array(surface.points.length);
  return (t: number, x: number, y: number) => {
    render(t, x, y);
    const source = surface.points;
    for (let j = 0; j < map.length; j++) {
      const i = 3 * j,
        k = map[j];
      points[i] = source[k];
      points[i + 1] = source[k + 1];
      points[i + 2] = source[k + 2];
    }
    return points;
  };
}

export function createSculptures({
  morphTargets: targets,
  seeds,
}: ParticleModel) {
  const output = new Float32Array(targets.face.length);
  const poses = new Map<Sculpt, ReturnType<typeof prepare>>();
  let faceOrder: Uint32Array | undefined, titleOrder: Uint32Array | undefined;
  function get(draw: Sculpt, contact: boolean) {
    let pose = poses.get(draw);
    if (!pose) {
      pose = prepare(
        draw,
        contact
          ? (faceOrder ??= spatialOrder(targets.face))
          : (titleOrder ??= spatialOrder(targets["about-me"])),
      );
      poses.set(draw, pose);
    }
    return pose;
  }
  // Keep the same set of even-indexed particles in the half-density renderer.
  let letters: Float32Array | undefined;
  function projects() {
    if (letters) return letters;
    letters = new Float32Array(targets.projects.length);
    const from = (titleOrder ??= spatialOrder(targets["about-me"]));
    const to = spatialOrder(targets.projects);
    const cursor = [0, 0];
    for (const i of from) {
      const parity = i % 2;
      while (to[cursor[parity]] % 2 !== parity) cursor[parity]++;
      const j = to[cursor[parity]++];
      letters[i] = targets.projects[j];
      letters[i + 1] = targets.projects[j + 1];
      letters[i + 2] = targets.projects[j + 2];
    }
    return letters;
  }
  // Warm one shape at a time between frames; a deep link can request it early.
  const storyQueue = [...chapters],
    contactQueue = Object.values(contacts);
  function warm(contact = false) {
    const queue = contact ? contactQueue : storyQueue;
    const draw = queue.shift();
    if (draw === chip) projects();
    if (draw) get(draw, contact);
    return queue.length > 0;
  }
  function story(local: number, exit: number, t: number) {
    const u = Math.max(0, (local - storyStart) / chapterSpan),
      i = Math.min(chapters.length - 1, Math.floor(u));
    const mix = exit > 0 ? exit : smoothstep01((u - i) / handoff);
    const a =
      exit > 0
        ? get(chip, false)(t, 0, 0)
        : mix === 1
          ? null
          : i === 0
            ? targets["about-me"]
            : get(chapters[i - 1], false)(t, 0, 0);
    const b = exit > 0 ? projects() : get(chapters[i], false)(t, 0, 0);
    if (!a || mix === 1) return b;
    for (let k = 0, j = 0; k < output.length; k += 3, j += 2) {
      const x = a[k],
        y = a[k + 1],
        dx = b[k] - x,
        dy = b[k + 1] - y;
      const bend = mix * (1 - mix),
        m = mix + bend * (seeds[j] - 0.5) * 0.72;
      const arc = bend * (0.62 + seeds[j + 1] * 0.5);
      output[k] = x + m * dx - arc * dy + (exit > 0 ? x * bend * 0.86 : 0);
      output[k + 1] = y + m * dy + arc * dx - (exit > 0 ? y * bend * 0.74 : 0);
      output[k + 2] =
        lerp(a[k + 2], b[k + 2], m) + bend * (seeds[j + 1] - 0.5) * 0.65;
    }
    return output;
  }

  let active: ContactId | null = null,
    age = 1,
    duration = 1;
  let previous: ContactId | null = null;
  const start = output.slice(),
    velocity = start.slice(),
    tangent = start.slice();
  function reset() {
    active = null;
    age = duration;
  }
  function contact(
    id: ContactId | null,
    dt: number,
    t: number,
    x: number,
    y: number,
    reduced: boolean,
    remaining = 1,
  ) {
    const changed = id !== active;
    if (changed) {
      if (!active && age >= duration) {
        output.set(targets.face);
        velocity.fill(0);
      }
      start.set(output);
      for (let i = 0; i < tangent.length; i++) {
        tangent[i] = Math.max(-4, Math.min(4, velocity[i]));
      }
      duration = id ? (active ? 0.25 : 0.32) : 0.42;
      age = 0;
      previous = active;
      active = id;
    }
    if (!active && age >= duration) return null;
    const destination = active
      ? get(contacts[active], true)(t, x, y)
      : targets.face;
    age = reduced ? duration : Math.min(duration, age + (changed ? 0 : dt));
    // On a fast reverse scroll, finish returning before the media field
    // takes over. Never wait for a wall-clock transition to finish.
    if (!id) age = Math.max(age, duration * (1 - remaining / 0.45));
    if (age >= duration) {
      if (dt > 0) {
        for (let i = 0; i < output.length; i++) {
          velocity[i] = (destination[i] - output[i]) / dt;
        }
      }
      output.set(destination);
      return output;
    }
    const u = age / duration,
      progress = smoothstep01(u);
    const carry = u * (1 - u) ** 2 * duration;
    const swell = progress * (1 - progress);
    const fold = previous === "linkedin" && id === "email";
    const compress = previous === "github" && id === "linkedin";
    const twist = previous === "publication" && !id;
    const unwind = previous === "email" && id === "publication";
    for (let i = 0, j = 0; i < output.length; i += 3, j += 2) {
      const dx = destination[i] - start[i],
        dy = destination[i + 1] - start[i + 1];
      const m =
        progress +
        swell *
          ((seeds[j] - 0.5) * 0.8 +
            (id === "email" ? destination[i] * 0.46 : 0));
      const arc = swell * (0.58 + seeds[j + 1] * 0.35 + (twist ? 1.32 : 0));
      const px =
        start[i] +
        dx * m -
        dy * arc +
        tangent[i] * carry +
        (unwind ? Math.sign(start[i + 2]) * 0.52 * swell : 0);
      const py =
        start[i + 1] +
        dy * m +
        dx * arc +
        tangent[i + 1] * carry -
        (compress ? swell * start[i + 1] * 1.4 : 0);
      const pz =
        lerp(start[i + 2], destination[i + 2], m) +
        swell * (seeds[j + 1] - 0.5) * 0.72 +
        tangent[i + 2] * carry -
        (fold ? swell * destination[i + 2] * 2 : 0);
      if (!changed && dt > 0) {
        velocity[i] = (px - output[i]) / dt;
        velocity[i + 1] = (py - output[i + 1]) / dt;
        velocity[i + 2] = (pz - output[i + 2]) / dt;
      }
      output[i] = px;
      output[i + 1] = py;
      output[i + 2] = pz;
    }
    return output;
  }
  return { story, contact, reset, warm };
}
