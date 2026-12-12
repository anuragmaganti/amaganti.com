import type {
  MediaArtworkManifest,
  MediaArtworkVariant,
  MediaShelfItem,
} from "@/config/media/types";

export const MEDIA_ARTWORK_HEIGHTS = [256, 512, 768] as const;

export function getMediaArtworkKey(item: MediaShelfItem) {
  return `${item.kind}:${item.id}`;
}

function isVariant(
  value: unknown,
  index: number,
): value is MediaArtworkVariant {
  if (!Array.isArray(value) || value.length !== 3) return false;
  const [src, width, height] = value;
  return (
    typeof src === "string" &&
    /^\/media-shelves\/[a-z-]+\/[a-z0-9-]+\.webp$/.test(src) &&
    Number.isInteger(width) &&
    width > 0 &&
    height === MEDIA_ARTWORK_HEIGHTS[index]
  );
}

// JSON imports infer arrays of strings and numbers. Validate the density order
// before generating srcset so a missing size can't shift every following one.
export function readArtworkManifest(
  source: Record<string, unknown>,
): MediaArtworkManifest {
  const result: Record<string, MediaArtworkVariant[]> = {};
  for (const [key, variants] of Object.entries(source)) {
    if (
      !Array.isArray(variants) ||
      variants.length !== MEDIA_ARTWORK_HEIGHTS.length ||
      !variants.every(isVariant)
    ) {
      throw new Error(`Invalid artwork for ${key}. Run npm run media:sync.`);
    }
    result[key] = variants;
  }
  return result;
}
