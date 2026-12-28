"use client";

import { lazy } from "react";

import { useHiddenTabTitle } from "@/hooks/use-hidden-tab-title";

// Prerender the complete portfolio. During hydration, give the intro a
// paint before the motion bundle competes with its stylesheet and font.
const PortfolioExperience = lazy(async () => {
  if (typeof window !== "undefined" && document.visibilityState === "visible") {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  }
  return import("@/components/portfolio-experience");
});

export default function HomePage() {
  useHiddenTabTitle();

  return <PortfolioExperience />;
}
