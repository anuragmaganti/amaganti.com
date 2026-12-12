"use client";

import { startTransition, useEffect, useState } from "react";

import { particleVisualConfig } from "@/config/visual";
import {
  normalizePositions,
  orientImportedPositions,
  parsePointCloudBuffer,
} from "@/lib/point-cloud-asset";

async function loadScan(signal: AbortSignal) {
  const response = await fetch(particleVisualConfig.headAsset.path, { signal });
  if (!response.ok) {
    throw new Error(`Point cloud request failed with ${response.status}`);
  }
  const points = parsePointCloudBuffer(await response.arrayBuffer());
  return normalizePositions(orientImportedPositions(points));
}

export function usePointCloudSource() {
  const [positions, setPositions] = useState<Float32Array | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadScan(signal)
      .then((scan) => {
        if (!signal.aborted) startTransition(() => setPositions(scan));
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          console.warn(
            "Falling back to the generated face point cloud.",
            error,
          );
        }
      });
    return () => controller.abort();
  }, []);

  return positions;
}
