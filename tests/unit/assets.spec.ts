import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";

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
import { parsePointCloudBuffer } from "@/lib/point-cloud-asset";

const asset = (src: string) => join(process.cwd(), "public", src);

test("all shelf densities match their on-disk dimensions and immutable URLs", async () => {
  const manifest = readArtworkManifest(artworkManifest);
  const items = mediaShelves.flatMap((shelf) => shelf.items);
  assert.deepEqual(
    Object.keys(manifest).sort(),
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
      assert.equal(
        src,
        `/media-shelves/${item.kind}/${item.id}-${hash}-${height}.webp`,
      );
      assert.partialDeepStrictEqual(
        await sharp(bytes).metadata(),
        {
          format: "webp",
          width,
          height,
        },
        src,
      );
      files.push(src);
    }
  }
  const contents = await readdir(asset("/media-shelves"), { recursive: true });
  const covers = contents
    .filter((file) => file.endsWith(".webp"))
    .map((file) => "/media-shelves/" + file.replaceAll("\\", "/"));
  assert.deepEqual(covers.sort(), files.sort());
});

test("project images and the share preview reserve their actual dimensions", async () => {
  const images = (projects as readonly ProjectEntry[]).flatMap((project) =>
    project.video
      ? [project.imageSrc, project.video.posterSrc]
      : [project.imageSrc],
  );
  for (const { src, width, height } of [...images, siteConfig.socialPreview]) {
    assert.partialDeepStrictEqual(
      await sharp(asset(src)).metadata(),
      {
        width,
        height,
      },
      src,
    );
  }
});

test("the scan route returns complete sampled XYZ points without inventing or dropping coordinates", async () => {
  const data = await readFile("assets/face-points.bin");
  const source = parsePointCloudBuffer(Uint8Array.from(data).buffer);
  const response = await getFacePoints();
  assert.ok(response.ok);
  const points = parsePointCloudBuffer(await response.arrayBuffer());
  const count = Math.min(
    source.length / 3,
    particleVisualConfig.density.maxPoints,
  );
  assert.equal(points.length, count * 3);

  // The route interleaves rows. Compare whole triplets, independent of their order.
  const triplet = (p: Float32Array, i: number) =>
    p.subarray(3 * i, 3 * i + 3).join(",");
  const stride = source.length / 3 / count;
  const expected = Array.from({ length: count }, (_, i) =>
    triplet(source, Math.floor(i * stride)),
  );
  const actual = Array.from({ length: count }, (_, i) => triplet(points, i));
  assert.deepEqual(actual.sort(), expected.sort());
});

test("rejects empty and incomplete XYZ input", () => {
  for (const bytes of [0, 4, 11, 13]) {
    assert.throws(
      () => parsePointCloudBuffer(new ArrayBuffer(bytes)),
      /Float32 XYZ triplets/,
    );
  }
});

test("non-finite coordinates cannot propagate into the camera bounds", () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    const buffer = new Float32Array([0, 0, 0, 1, invalid, 3]).buffer;
    assert.throws(() => parsePointCloudBuffer(buffer), /point 1/);
  }
});
