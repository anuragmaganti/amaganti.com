import { chapterSpan, handoff, storyStart } from "@/config/content-sections";
import type { outroLinks } from "@/config/site";
import { smoothstep01 } from "@/lib/math";
import { intoTitle, morphFlow, sampleMorph } from "@/lib/particle-morph";
import type { ParticleModel, ParticleMorph } from "@/lib/particle-runtime";
import { cell, dna } from "./biology";
import { git, linkedin, plane } from "./contact";
import { Surface, type Sculpt } from "./geometry";
import { chip, network, pump } from "./industry";

export type ContactId = (typeof outroLinks)[number]["id"];
const contacts = { github: git, linkedin, email: plane, publication: dna };
const chapters = [cell, network, pump, chip];

const chapterFlows = [
  morphFlow(-0.18, 0.54, 0.58, [0.32, 0, 0, 0.69]),
  morphFlow(0.34, 0.51),
  morphFlow(-0.29, 0.58),
  morphFlow(0.37, 0.5),
];
const contactFlows = {
  github: morphFlow(0.29, 0.45),
  linkedin: morphFlow(-0.25, 0.59),
  email: morphFlow(0.35, 0.53),
  publication: morphFlow(-0.32, 0.49),
};
const returnFlow = morphFlow(0.42, 0.6);
const surfaces = [...chapters, ...Object.values(contacts)];

function prepare(draw: Sculpt, count: number) {
  const surface = new Surface(count, surfaces.indexOf(draw) + 1);
  function render(t: number, x: number, y: number) {
    surface.reset();
    draw(surface, t, x, y);
    return surface.points;
  }
  // Count the surface weights, then populate the initial pose.
  render(0, 0, 0);
  render(0, 0, 0);
  return render;
}

export function createSculptures({
  morphTargets: targets,
  seeds,
}: ParticleModel) {
  const output = new Float32Array(targets.face.length);
  const poses = new Map<Sculpt, ReturnType<typeof prepare>>();
  function get(draw: Sculpt) {
    let pose = poses.get(draw);
    if (!pose) {
      pose = prepare(draw, output.length / 3);
      poses.set(draw, pose);
    }
    return pose;
  }
  // Warm one shape at a time between frames; a deep link can request it early.
  const storyQueue = [...chapters],
    contactQueue = Object.values(contacts);
  function warm(contact = false) {
    const queue = contact ? contactQueue : storyQueue;
    const draw = queue.shift();
    if (draw) get(draw);
    return queue.length > 0;
  }
  // Let the selected backend interpolate the two live poses. A hold uses
  // one surface, and the headings reuse the original static targets.
  const pose: ParticleMorph = {
    from: targets.face,
    to: targets.face,
    blend: 0,
    flow: null,
  };
  function story(local: number, exit: number, t: number, reduced = false) {
    const u = Math.max(0, (local - storyStart) / chapterSpan);
    const i = Math.min(chapters.length - 1, Math.floor(u));
    const progress = exit > 0 ? exit : (u - i) / handoff;
    pose.to = exit > 0 ? targets.projects : get(chapters[i])(t, 0, 0);
    if (progress >= 1) {
      pose.from = pose.to;
      pose.flow = null;
      pose.blend = 1;
    } else {
      pose.from =
        exit > 0
          ? get(chip)(t, 0, 0)
          : i === 0
            ? targets["about-me"]
            : get(chapters[i - 1])(t, 0, 0);
      pose.flow = reduced ? null : exit > 0 ? intoTitle : chapterFlows[i];
      pose.blend = reduced ? smoothstep01(progress) : progress;
    }
    return pose;
  }

  const point = { x: 0, y: 0, z: 0 };
  let active: ContactId | null = null,
    age = 1,
    duration = 1;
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
      active = id;
    }
    if (!active && age >= duration) return null;
    const destination = active ? get(contacts[active])(t, x, y) : targets.face;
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
    const u = age / duration;
    const carry = u * (1 - u) ** 2 * duration;
    const flow = id ? contactFlows[id] : returnFlow;
    for (let i = 0, j = 0; i < output.length; i += 3, j += 2) {
      sampleMorph(
        point,
        start,
        destination,
        i,
        u,
        flow,
        seeds[j] - 0.5,
        seeds[j + 1] - 0.5,
      );
      // Keep the incoming velocity when the user changes links mid-flight.
      const px = point.x + tangent[i] * carry;
      const py = point.y + tangent[i + 1] * carry;
      const pz = point.z + tangent[i + 2] * carry;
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
