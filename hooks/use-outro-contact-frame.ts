"use client";

import { useEffect, useRef } from "react";

import type { OutroContactFrame } from "@/lib/viewport-cloud-layout";

type ContactFrame = OutroContactFrame & {
  placeBelowFace: (bottom: number) => void;
};

export function useOutroContactFrame(invalidate: () => void) {
  const frameRef = useRef<ContactFrame | null>(null);

  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(
      ".outro-contact-overlay-shell",
    );
    const links = shell?.querySelector<HTMLElement>(".outro-contact-overlay");
    if (!shell || !links) return;

    let frameId = 0;
    const measure = () => {
      frameId = 0;
      const styles = getComputedStyle(shell);
      let lastBottom = Number.NEGATIVE_INFINITY;
      frameRef.current =
        styles.position === "fixed"
          ? {
              height: links.offsetHeight,
              bottomInset: Number.parseFloat(styles.paddingBottom) || 0,
              placeBelowFace(faceBottom) {
                const bottom = faceBottom + 16;
                if (Math.abs(bottom - lastBottom) <= 0.5) return;
                shell.style.setProperty("--outro-head-bottom", bottom + "px");
                lastBottom = bottom;
              },
            }
          : null;
      invalidate();
    };
    const scheduleMeasure = () => {
      if (!frameId) frameId = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(links);
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    scheduleMeasure();

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      shell.style.removeProperty("--outro-head-bottom");
      frameRef.current = null;
    };
  }, [invalidate]);

  return frameRef;
}
