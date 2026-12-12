import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import sharp from "sharp";

import { GET as getFacePoints } from "@/app/models/face-points.bin/route";
import { mediaShelves } from "@/config/media-shelves";
import {
  getMediaArtworkKey,
  readArtworkManifest,
} from "@/config/media/artwork";
import artworkManifest from "@/config/media/artwork-manifest.json";
import { projects, type ProjectEntry } from "@/config/projects";
import { siteConfig } from "@/config/site";
import { particleVisualConfig } from "@/config/visual";
import {
  parsePointCloudBuffer,
  samplePositions,
} from "@/lib/point-cloud-asset";

const asset = (src: string) => join(process.cwd(), "public", src);

test("all shelf densities match their on-disk dimensions and immutable URLs", async () => {
  const manifest = readArtworkManifest(artworkManifest);
  const items = mediaShelves.flatMap((shelf) => shelf.items);
  expect(Object.keys(manifest).sort()).toEqual(
    items.map(getMediaArtworkKey).sort(),
  );
  const files: string[] = [];
  for (const item of items) {
    for (const [src, width, height] of manifest[getMediaArtworkKey(item)]) {
      const bytes = await readFile(asset(src));
      const hash = createHash("sha256")
        .update(bytes)
        .digest("hex")
        .slice(0, 10);
      expect(src).toBe(
        `/media-shelves/${item.kind}/${item.id}-${hash}-${height}.webp`,
      );
      expect(await sharp(bytes).metadata(), src).toMatchObject({
        format: "webp",
        width,
        height,
      });
      files.push(src);
    }
  }
  const contents = await readdir(asset("/media-shelves"), { recursive: true });
  const covers = contents
    .filter((file) => file.endsWith(".webp"))
    .map((file) => "/media-shelves/" + file.replaceAll("\\", "/"));
  expect(covers.sort()).toEqual(files.sort());
});

test("project images and the share preview reserve their actual dimensions", async () => {
  const images = (projects as readonly ProjectEntry[]).flatMap((project) =>
    project.video
      ? [project.imageSrc, project.video.posterSrc]
      : [project.imageSrc],
  );
  for (const { src, width, height } of [...images, siteConfig.socialPreview]) {
    expect(await sharp(asset(src)).metadata(), src).toMatchObject({
      width,
      height,
    });
  }
});

test("the deployed scan preserves the exact coordinates and order used by the renderer", async () => {
  const data = await readFile("assets/face-points.bin");
  const source = parsePointCloudBuffer(Uint8Array.from(data).buffer);
  const response = await getFacePoints();
  const points = parsePointCloudBuffer(await response.arrayBuffer());
  const limit = particleVisualConfig.density.maxPoints;
  expect(points).toHaveLength(limit * 3);
  expect(points).toEqual(samplePositions(source, limit));
});

test("non-finite coordinates cannot propagate into the camera bounds", () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    const buffer = new Float32Array([0, 0, 0, 1, invalid, 3]).buffer;
    expect(() => parsePointCloudBuffer(buffer)).toThrow(/point 1/);
  }
});
