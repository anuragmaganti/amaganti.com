import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { particleVisualConfig } from "@/config/visual";
import {
  parsePointCloudBuffer,
  samplePositions,
} from "@/lib/point-cloud-asset";

export const dynamic = "force-static";

// Keep the full scan as source, but only ship the points the renderer uses.
export async function GET() {
  const scan = await readFile(join(process.cwd(), "assets/face-points.bin"));
  const positions = parsePointCloudBuffer(Uint8Array.from(scan).buffer);
  const sampled = samplePositions(
    positions,
    particleVisualConfig.density.maxPoints,
  );

  return new Response(sampled, {
    headers: { "Content-Type": "application/octet-stream" },
  });
}
