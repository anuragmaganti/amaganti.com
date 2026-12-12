"use client";

import { useMotionValue } from "motion/react";
import { useEffect, useState, type RefObject } from "react";

import { portfolioSections, type SectionId } from "@/config/sections";
import { TOUCH_PRIMARY_QUERY } from "@/hooks/use-media-query";
import { createSceneTimeline } from "@/lib/scene-timeline";
import type { SceneTimeline } from "@/lib/scene-types";

export function usePortfolioScrollProgress(
  shellRef: RefObject<HTMLDivElement | null>,
) {
  return useMeasuredScrollProgress(shellRef);
}

export function useSectionScrollProgress(
  sectionRef: RefObject<HTMLElement | null>,
  timeline: SceneTimeline,
) {
  // A section's top can move when earlier content resizes, even if its own
  // dimensions stay the same. The measured timeline captures those changes.
  return useMeasuredScrollProgress(sectionRef, timeline);
}

function useMeasuredScrollProgress(
  shellRef: RefObject<HTMLElement | null>,
  layoutVersion?: SceneTimeline,
) {
  const progress = useMotionValue(0);

  useEffect(() => {
    let frameId = 0;
    let observer: ResizeObserver | null = null;
    let needsMeasurement = true;
    let shellTop = 0;
    let scrollableHeight = 1;

    const update = () => {
      frameId = 0;
      const shell = shellRef.current;

      if (!shell) return;

      if (needsMeasurement) {
        const rect = shell.getBoundingClientRect();

        shellTop = rect.top + window.scrollY;
        scrollableHeight = Math.max(shell.scrollHeight - window.innerHeight, 1);
        needsMeasurement = false;
      }

      progress.set(clamp01((window.scrollY - shellTop) / scrollableHeight));
    };
    const scheduleUpdate = () => {
      if (frameId) {
        return;
      }

      frameId = window.requestAnimationFrame(update);
    };
    const scheduleMeasurement = () => {
      needsMeasurement = true;
      scheduleUpdate();
    };

    scheduleMeasurement();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleMeasurement, { passive: true });
    window.addEventListener("load", scheduleMeasurement);

    if (shellRef.current) {
      observer = new ResizeObserver(scheduleMeasurement);
      observer.observe(shellRef.current);
    }

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleMeasurement);
      window.removeEventListener("load", scheduleMeasurement);
      observer?.disconnect();
    };
  }, [layoutVersion, progress, shellRef]);

  return progress;
}

export function useMeasuredSceneTimeline(
  shellRef: RefObject<HTMLDivElement | null>,
) {
  const [timeline, setTimeline] = useState<SceneTimeline>(() =>
    createSceneTimeline(),
  );

  useEffect(() => {
    const shell = shellRef.current;

    if (!shell) {
      return;
    }

    let frameId = 0;
    const observer = new ResizeObserver(() => scheduleMeasure());
    const touch = window.matchMedia(TOUCH_PRIMARY_QUERY);
    let width = window.innerWidth;
    let lastY = window.scrollY;
    let previous: {
      timeline: SceneTimeline;
      height: number;
      top: number;
    } | null = null;
    let anchor: { id: SectionId; fraction: number } | null = null;
    let releaseFrame = 0;

    const rememberScroll = () => {
      if (!anchor && width === window.innerWidth) lastY = window.scrollY;
    };
    const release = () => {
      anchor = null;
      lastY = window.scrollY;
    };

    const measure = () => {
      frameId = 0;
      const shellRect = shell.getBoundingClientRect();
      const scrollableHeight = Math.max(
        shell.scrollHeight - window.innerHeight,
        1,
      );
      const starts = portfolioSections.map((section) => {
        const element = shell.querySelector<HTMLElement>(
          `[data-portfolio-section-id="${section.id}"]`,
        );

        if (!element) {
          return null;
        }

        return clamp01(
          (element.getBoundingClientRect().top - shellRect.top) /
            scrollableHeight,
        );
      });
      const measuredRanges: Partial<Record<SectionId, [number, number]>> = {};

      portfolioSections.forEach((section, index) => {
        const start = starts[index];

        if (start === null) {
          return;
        }

        const nextStart = starts[index + 1];
        const end =
          nextStart === null || nextStart === undefined ? 1 : nextStart;
        measuredRanges[section.id] = [start, Math.max(start + 0.0001, end)];
      });

      const nextTimeline = createSceneTimeline(measuredRanges);
      // Safari can preserve an absolute scroll offset across a fold or
      // rotation, landing on an unrelated project. Remap the old section's
      // progress through the resize, including follow-up card/typography
      // measurements. Ignore height-only toolbar changes and new gestures.
      if (
        touch.matches &&
        previous &&
        width !== window.innerWidth &&
        !anchor &&
        lastY > 0
      ) {
        const progress = clamp01((lastY - previous.top) / previous.height);
        const { height, timeline: prior } = previous;
        const ranges = prior.sectionRanges;
        const section =
          portfolioSections.find(
            ({ id }) => progress + 1 / height < ranges[id][1],
          ) ?? portfolioSections.at(-1)!;
        const [start, end] = ranges[section.id];
        anchor = {
          id: section.id,
          fraction: clamp01((progress - start) / (end - start)),
        };
      }
      width = window.innerWidth;
      const top = shellRect.top + window.scrollY;
      if (anchor) {
        const [start, end] = nextTimeline.sectionRanges[anchor.id];
        const target =
          top + (start + (end - start) * anchor.fraction) * scrollableHeight;
        window.scrollTo({ top: target, behavior: "instant" });
        cancelAnimationFrame(releaseFrame);
        releaseFrame = requestAnimationFrame(() => {
          releaseFrame = requestAnimationFrame(() => {
            // Another resize can already have changed the browser's native
            // scroll offset before its measurement runs. Keep the old anchor.
            if (width === window.innerWidth) release();
          });
        });
      }
      previous = { timeline: nextTimeline, height: scrollableHeight, top };
      lastY = window.scrollY;
      setTimeline((current) =>
        haveSameSectionRanges(current, nextTimeline) ? current : nextTimeline,
      );
    };
    const scheduleMeasure = () => {
      if (frameId) {
        return;
      }

      frameId = window.requestAnimationFrame(measure);
    };

    observer.observe(shell);
    shell
      .querySelectorAll<HTMLElement>("[data-portfolio-section-id]")
      .forEach((element) => observer.observe(element));
    window.addEventListener("scroll", rememberScroll, { passive: true });
    window.addEventListener("pointerdown", release, { passive: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    window.addEventListener("load", scheduleMeasure);
    scheduleMeasure();

    return () => {
      window.cancelAnimationFrame(frameId);
      cancelAnimationFrame(releaseFrame);
      window.removeEventListener("scroll", rememberScroll);
      window.removeEventListener("pointerdown", release);
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("load", scheduleMeasure);
      observer.disconnect();
    };
  }, [shellRef]);

  return timeline;
}

function haveSameSectionRanges(current: SceneTimeline, next: SceneTimeline) {
  return portfolioSections.every((section) => {
    const currentRange = current.sectionRanges[section.id];
    const nextRange = next.sectionRanges[section.id];

    return (
      Math.abs(currentRange[0] - nextRange[0]) < 0.00001 &&
      Math.abs(currentRange[1] - nextRange[1]) < 0.00001
    );
  });
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}
