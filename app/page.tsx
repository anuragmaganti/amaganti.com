"use client";

import { lazy } from "react";

// Prerender the complete portfolio, but let the first paint precede the
// motion and interaction bundle.
const PortfolioExperience = lazy(
  () => import("@/components/portfolio-experience"),
);

export default function HomePage() {
  return <PortfolioExperience />;
}
