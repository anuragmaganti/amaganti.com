import {
  getMediaArtworkKey,
  readArtworkManifest,
} from "@/config/media/artwork";
import artworkManifest from "@/config/media/artwork-manifest.json";
import type { MediaArtworkVariant, MediaShelfItem } from "@/config/media/types";

type MediaArtworkSources = {
  src: string;
  srcSet: string;
  variants: readonly MediaArtworkVariant[];
};

const manifest = readArtworkManifest(artworkManifest);
const localArtwork = new Map<string, MediaArtworkSources>(
  Object.entries(manifest).map(([key, variants]) => [
    key,
    {
      src: variants[1][0],
      srcSet: variants.map(([src], index) => `${src} ${index + 1}x`).join(", "),
      variants,
    },
  ]),
);

export function getMediaArtworkSources(
  item: MediaShelfItem,
): MediaArtworkSources {
  const key = getMediaArtworkKey(item);
  const sources = localArtwork.get(key);
  if (!sources) {
    throw new Error(`Missing artwork for ${key}. Run npm run media:sync.`);
  }
  return sources;
}

export function getPreferredMediaArtworkSource(
  item: MediaShelfItem,
  devicePixelRatio = 1,
) {
  const { variants } = getMediaArtworkSources(item);
  const densityIndex = Math.min(
    variants.length - 1,
    Math.max(0, Math.ceil(devicePixelRatio) - 1),
  );

  return variants[densityIndex][0];
}
