import assert from "node:assert/strict";
import { describe, test } from "node:test";
import * as THREE from "three";

import { contentSectionsById } from "@/config/content-sections";
import { portfolioSections } from "@/config/sections";
import {
  createResolutionController,
  resolveScenePixelRatio,
} from "@/lib/scene-resolution";
import {
  createStoryScenePhases,
  createSampledScene,
  createSceneTimeline,
  createSceneTimelineFromSections,
  getTimelineProgressPoint,
  sampleSceneProgress,
} from "@/lib/scene-timeline";
import {
  applyViewportCloudLayout,
  createCloudLayoutResources,
} from "@/lib/viewport-cloud-layout";

describe("scene engine contract", () => {
  test("gives the About morph room after reading and joins Projects continuously", () => {
    const timeline = createSceneTimeline();
    const originalRanges = timeline.phases.map((phase) => [...phase.range]);
    const phases = createStoryScenePhases(timeline.phases);
    const reading = phases.find((phase) => phase.key === "about-reading")!;
    const morph = phases.find((phase) => phase.key === "about-title")!;
    const projects = phases.find((phase) => phase.key === "projects-hero")!;
    assert.equal(
      reading.range[1],
      getTimelineProgressPoint(
        timeline,
        "about-stage",
        contentSectionsById["about-me"].exit,
      ),
    );
    assert.equal(morph.range[0], reading.range[1]);
    assert.equal(morph.range[1], projects.range[0]);
    const projectStart = timeline.sectionRanges["projects-stage"][0];
    assert.ok(morph.range[0] < projectStart && projectStart < morph.range[1]);
    assert.deepEqual(
      timeline.phases.map((phase) => phase.range),
      originalRanges,
    );

    for (let index = 1; index < phases.length; index += 1) {
      assert.equal(phases[index].range[0], phases[index - 1].range[1]);
    }

    const index = { current: 0 };
    const scene = createSampledScene(phases);
    const duration = morph.range[1] - morph.range[0];
    for (const fraction of [0.2, 0.5, 0.8, 0.5, 0.2]) {
      sampleSceneProgress(
        morph.range[0] + duration * fraction,
        phases,
        index,
        scene,
      );
      assert.equal(scene.current.key, "about-title");
      assert.equal(scene.next.key, "projects-hero");
      assert.ok(Math.abs(scene.linearMix - fraction) < 5e-9);
      assert.ok(
        Math.abs(scene.mix - fraction * fraction * (3 - 2 * fraction)) < 5e-9,
      );
    }

    for (const boundary of [reading.range[0], morph.range[0], morph.range[1]]) {
      sampleSceneProgress(boundary - 0.0000001, phases, index, scene);
      const before = [
        ...scene.cloud.position,
        scene.cloud.scale,
        ...scene.camera.position,
      ];
      sampleSceneProgress(boundary + 0.0000001, phases, index, scene);
      const after = [
        ...scene.cloud.position,
        scene.cloud.scale,
        ...scene.camera.position,
      ];
      after.forEach((value, offset) =>
        assert.ok(Math.abs(value - before[offset]) < 5e-7),
      );
    }
  });

  test("reuses layout projections without changing morphs, resize, or copy placement", () => {
    const phases = createSceneTimeline().phases;
    const scene = createSampledScene(phases);
    const phaseIndex = { current: 0 };
    const resources = createCloudLayoutResources();
    const cloud = new THREE.Points();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const from = new THREE.Box3(
      new THREE.Vector3(-0.6, -0.9, -0.25),
      new THREE.Vector3(0.6, 0.9, 0.25),
    );
    const to = from.clone().expandByScalar(0.1);
    let projections = 0;
    const project = resources.corner.project.bind(resources.corner);
    resources.corner.project = (activeCamera) => {
      projections += 1;
      return project(activeCamera);
    };

    try {
      for (const [width, height] of [
        [1440, 900],
        [768, 900],
        [390, 844],
        [956, 440],
      ]) {
        let intro = {
          left: 24,
          right: width * 0.45,
          top: 50,
          bottom: 200,
          centered: width <= 900,
        };
        let outro = { height: 108, bottomInset: 88 };
        for (const progress of [0, 0.02, 0.2, 0.5, 0.95, 1, 0.5, 0]) {
          sampleSceneProgress(progress, phases, phaseIndex, scene);
          camera.aspect = width / height;
          camera.fov = scene.camera.fov;
          camera.position.set(...scene.camera.position);
          camera.lookAt(new THREE.Vector3(...scene.camera.target));
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();

          const layout = (
            layoutResources: ReturnType<typeof createCloudLayoutResources>,
          ) => {
            cloud.position.set(...scene.cloud.position);
            cloud.rotation.set(...scene.cloud.rotation);
            cloud.scale.setScalar(scene.cloud.scale);
            const scale = applyViewportCloudLayout({
              cloud,
              camera,
              phaseState: scene,
              blend: scene.mix,
              boundsFrom: from,
              boundsTo: to,
              viewportWidth: width,
              viewportHeight: height,
              introCopyFrame: intro,
              resources: layoutResources,
              outroContactFrame: outro,
            });
            cloud.updateMatrixWorld();
            return { scale, matrix: cloud.matrixWorld.toArray() };
          };

          const compareLayout = () =>
            assert.deepEqual(
              layout(resources),
              layout(createCloudLayoutResources()),
            );
          compareLayout();
          const projectionCount = projections;
          cloud.rotation.x += 0.05;
          cloud.rotation.y -= 0.1;
          cloud.updateMatrixWorld();
          compareLayout();
          assert.equal(projections, projectionCount);

          // New font measurements, contact rows, and morph bounds must all
          // invalidate the result, even at the exact same scroll position.
          intro = { ...intro, bottom: intro.bottom + 12 };
          compareLayout();
          outro = { ...outro, height: outro.height + 8 };
          compareLayout();
          to.max.y += 0.01;
          compareLayout();
          camera.position.x += 0.03;
          camera.updateMatrixWorld();
          compareLayout();
        }
      }
    } finally {
      cloud.geometry.dispose();
      (cloud.material as THREE.Material).dispose();
    }
  });

  test("uses native phone and tablet resolution within the canvas budget", () => {
    assert.equal(resolveScenePixelRatio(3, true, 430, 932), 3);
    assert.equal(resolveScenePixelRatio(3, true, 951, 620), 3);
    assert.equal(resolveScenePixelRatio(2, true, 1366, 1024), 2);
    assert.equal(resolveScenePixelRatio(1.5, true, 820, 1180), 1.5);
    assert.equal(resolveScenePixelRatio(3, false, 1920, 1080), 2);
    assert.equal(resolveScenePixelRatio(Number.NaN, true, 390, 844), 1);
  });

  test("backs off after sustained misses and recovers without reacting to idle gaps", () => {
    for (const rate of [60, 120]) {
      const controller = createResolutionController(3);
      const sample = (count: number, seconds: number) => {
        let value = 0;
        for (let i = 0; i < count; i++) value = controller.sample(seconds);
        return value;
      };
      assert.equal(sample(120, 1 / rate), 3);
      assert.equal(controller.sample(1), 3);
      assert.equal(sample(59, 1 / 30), 3);
      assert.equal(controller.sample(1 / 30), 2.5);
      assert.equal(sample(299, 1 / rate), 2.5);
      assert.equal(controller.sample(1 / rate), 3);
      assert.equal(sample(600, 1 / 30), 1.5);
    }
  });

  test("derives a continuous timeline from the section registry", () => {
    const timeline = createSceneTimeline();

    assert.equal(timeline.phases[0].range[0], 0);
    assert.equal(timeline.phases.at(-1)?.range[1], 1);
    assert.deepEqual(
      Object.keys(timeline.sectionRanges),
      portfolioSections.map((section) => section.id),
    );

    for (let index = 1; index < timeline.phases.length; index += 1) {
      const previous = timeline.phases[index - 1];
      const current = timeline.phases[index];

      assert.equal(current.range[0], previous.range[1]);
      assert.ok(current.range[1] >= current.range[0]);
    }
  });

  test("reuses one sampled frame while traversing in either direction", () => {
    const phases = createSceneTimeline().phases;
    const phaseIndexRef = { current: 0 };
    const sample = createSampledScene(phases);
    const cameraPosition = sample.camera.position;
    const cameraTarget = sample.camera.target;
    const cloudPosition = sample.cloud.position;
    const cloudRotation = sample.cloud.rotation;

    for (const progress of [0, 0.38, 0.92, 0.61, 0.12, 1]) {
      assert.equal(
        sampleSceneProgress(progress, phases, phaseIndexRef, sample),
        sample,
      );
      assert.equal(sample.camera.position, cameraPosition);
      assert.equal(sample.camera.target, cameraTarget);
      assert.equal(sample.cloud.position, cloudPosition);
      assert.equal(sample.cloud.rotation, cloudRotation);
      assert.ok(sample.mix >= 0);
      assert.ok(sample.mix <= 1);
    }
  });

  test("holds the preceding particle scene across a beatless section", () => {
    const intro = portfolioSections[0];
    const about = portfolioSections[1];
    const timeline = createSceneTimelineFromSections(
      [intro, { id: "static-copy", sceneBeats: [] }, about],
      {
        intro: [0, 0.25],
        "static-copy": [0.25, 0.75],
        "about-stage": [0.75, 1],
      },
    );
    const phaseIndexRef = { current: 0 };
    const sample = createSampledScene(timeline.phases);

    sampleSceneProgress(0.5, timeline.phases, phaseIndexRef, sample);

    assert.equal(sample.current.key, "section:static-copy:hold:start");
    assert.equal(sample.next.key, "section:static-copy:hold:end");
    assert.equal(sample.current.cloud.shape, "face");
    assert.equal(sample.next.cloud.shape, "face");
  });

  test("morphs continuously from the media field into the outro face", () => {
    const timeline = createSceneTimeline();
    const phaseIndexRef = { current: 0 };
    const sample = createSampledScene(timeline.phases);
    let previousMix = 0;
    for (const local of [0.05, 0.3, 0.6]) {
      sampleSceneProgress(
        getTimelineProgressPoint(timeline, "outro", local),
        timeline.phases,
        phaseIndexRef,
        sample,
      );
      assert.equal(sample.current.cloud.shape, "project-field");
      assert.equal(sample.next.cloud.shape, "face");
      assert.ok(previousMix < sample.mix && sample.mix < 1);
      previousMix = sample.mix;
    }

    const settled = sampleSceneProgress(
      getTimelineProgressPoint(timeline, "outro", 0.8),
      timeline.phases,
      phaseIndexRef,
      sample,
    );
    assert.equal(settled.cloud.shape, "face");
  });
});
