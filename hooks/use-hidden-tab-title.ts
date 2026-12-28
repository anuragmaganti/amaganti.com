"use client";

import { useEffect } from "react";

import { hiddenTabTitles } from "@/config/site";

export function useHiddenTabTitle() {
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const originalTitle = document.title;
    let lastIndex = -1;
    let leavingPage = false;
    let keepTitleUntil = 0;

    // Opening a project in a new tab should leave the portfolio identifiable.
    function handleClick(event: MouseEvent) {
      if (
        event.target instanceof Element &&
        event.target.closest("a[href], [download]")
      ) {
        keepTitleUntil = performance.now() + 1500;
      }
    }

    function handlePageTransition(event: PageTransitionEvent) {
      leavingPage = event.type === "pagehide";
      document.title = originalTitle;
    }

    function handleVisibilityChange() {
      if (!document.hidden) {
        document.title = originalTitle;
        return;
      }
      if (leavingPage || performance.now() < keepTitleUntil) return;

      const count = hiddenTabTitles.length;
      const index = Math.floor(Math.random() * count);
      lastIndex = index === lastIndex ? (index + 1) % count : index;
      document.title = hiddenTabTitles[lastIndex];
    }

    document.addEventListener("click", handleClick, { capture: true, signal });
    document.addEventListener("visibilitychange", handleVisibilityChange, {
      signal,
    });
    window.addEventListener("pagehide", handlePageTransition, { signal });
    window.addEventListener("pageshow", handlePageTransition, { signal });

    return () => {
      controller.abort();
      document.title = originalTitle;
    };
  }, []);
}
