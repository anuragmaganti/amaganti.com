import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { mediaShelves } from "@/config/media-shelves";
import {
  getMediaArtworkKey,
  MEDIA_ARTWORK_HEIGHTS,
} from "@/config/media/artwork";
import type {
  MediaArtworkManifest,
  MediaArtworkVariant,
  MediaShelfItem,
} from "@/config/media/types";

const publicDir = path.resolve("public");
const manifestPath = path.resolve("config/media/artwork-manifest.json");
const concurrency = 4;

async function optimize(item: MediaShelfItem) {
  const response = await fetch(item.artwork.src, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(
      `Unable to download ${item.title}: ${response.status} ${response.statusText}`,
    );
  }
  const source = Buffer.from(await response.arrayBuffer());
  const variants = await Promise.all(
    MEDIA_ARTWORK_HEIGHTS.map(async (height) => {
      const { data, info } = await sharp(source)
        .rotate()
        .resize({ height, fit: "inside" })
        .webp({ effort: 5, quality: 84, smartSubsample: true })
        .toBuffer({ resolveWithObject: true });
      const hash = createHash("sha256").update(data).digest("hex").slice(0, 10);
      const src = `/media-shelves/${item.kind}/${item.id}-${hash}-${height}.webp`;
      const entry: MediaArtworkVariant = [src, info.width, info.height];
      return { entry, data };
    }),
  );
  return { key: getMediaArtworkKey(item), variants };
}

async function replaceFile(file: string, contents: Buffer | string) {
  const temp = file + "." + process.pid + ".tmp";
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(temp, contents);
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

async function previousSources() {
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const manifest: MediaArtworkManifest = JSON.parse(raw);
  return Object.values(manifest).flatMap((variants) =>
    variants.map(([src]) => src),
  );
}

async function main() {
  const items = mediaShelves.flatMap((shelf) => shelf.items);
  const keys = new Set(items.map(getMediaArtworkKey));
  if (
    !items.length ||
    keys.size !== items.length ||
    items.some((item) => !/^[a-z0-9-]+$/.test(item.id))
  ) {
    throw new Error(
      "Catalog IDs must be unique within each media category and use lowercase slugs.",
    );
  }
  const previous = await previousSources();
  const entries: Record<string, MediaArtworkVariant[]> = {};
  const current = new Set<string>();
  // Keep the current catalog usable through network failures. Content hashes
  // let old and new files coexist until the manifest can switch atomically.
  const optimized: Awaited<ReturnType<typeof optimize>>[] = [];
  for (let start = 0; start < items.length; start += concurrency) {
    optimized.push(
      ...(await Promise.all(
        items.slice(start, start + concurrency).map(optimize),
      )),
    );
  }
  for (const { key, variants } of optimized) {
    entries[key] = variants.map(({ entry }) => entry);
    for (const {
      entry: [src],
      data,
    } of variants) {
      await replaceFile(path.join(publicDir, src), data);
      current.add(src);
    }
  }
  await replaceFile(manifestPath, JSON.stringify(entries) + "\n");
  for (const src of previous) {
    if (
      !current.has(src) &&
      /^\/media-shelves\/[a-z-]+\/[a-z0-9-]+-[a-f0-9]{10}-\d+\.webp$/.test(src)
    ) {
      await rm(path.join(publicDir, src), { force: true });
    }
  }
  console.log(
    `Optimized ${items.length} covers into ${current.size} local images.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
