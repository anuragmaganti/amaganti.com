"use client";

import { useEffect, useState } from "react";

import { TOUCH_PRIMARY_QUERY } from "@/hooks/use-media-query";
import { resolveScenePixelRatio } from "@/lib/scene-resolution";

export function useIsDarkTheme() {
  const [isDarkTheme, setIsDarkTheme] = useState(
    () =>
      typeof document === "undefined" ||
      document.documentElement.dataset.theme !== "light",
  );

  useEffect(() => {
    const root = document.documentElement;
    const syncTheme = () => {
      setIsDarkTheme(root.dataset.theme !== "light");
    };
    const observer = new MutationObserver(syncTheme);

    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    syncTheme();

    return () => {
      observer.disconnect();
    };
  }, []);

  return isDarkTheme;
}

function readScenePixelRatio() {
  return resolveScenePixelRatio(
    window.devicePixelRatio,
    window.matchMedia(TOUCH_PRIMARY_QUERY).matches,
    window.innerWidth,
    window.innerHeight,
  );
}

export function useScenePixelRatio() {
  // The canvas only mounts in the browser. Allocate its final buffer up front.
  const [scenePixelRatio, setScenePixelRatio] = useState(readScenePixelRatio);

  useEffect(() => {
    let resolutionQuery: MediaQueryList | null = null;
    const coarsePointerQuery = window.matchMedia(TOUCH_PRIMARY_QUERY);

    const updateScenePixelRatio = () => {
      const devicePixelRatio = window.devicePixelRatio || 1;
      setScenePixelRatio(readScenePixelRatio());

      resolutionQuery?.removeEventListener("change", updateScenePixelRatio);
      resolutionQuery = window.matchMedia(
        `(resolution: ${devicePixelRatio}dppx)`,
      );
      resolutionQuery.addEventListener("change", updateScenePixelRatio);
    };

    updateScenePixelRatio();
    window.addEventListener("resize", updateScenePixelRatio, {
      passive: true,
    });
    coarsePointerQuery.addEventListener("change", updateScenePixelRatio);

    return () => {
      window.removeEventListener("resize", updateScenePixelRatio);
      coarsePointerQuery.removeEventListener("change", updateScenePixelRatio);
      resolutionQuery?.removeEventListener("change", updateScenePixelRatio);
    };
  }, []);

  return scenePixelRatio;
}
