"use client";

import useEmblaCarousel from "embla-carousel-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useEffectEvent, useState, type KeyboardEvent } from "react";

import { useNaturalEmblaMotion } from "@/features/media-shelves/use-natural-embla-motion";

type MediaShelfCarouselOptions = {
  onScroll: () => void;
  onSlidesInView: (indexes: readonly number[]) => void;
};

export function useMediaShelfCarousel({
  onScroll,
  onSlidesInView,
}: MediaShelfCarouselOptions) {
  const reducedMotion = Boolean(useReducedMotion());
  const [isDragging, setIsDragging] = useState(false);
  // Each slide owns its leading gap. The first one lines up with the heading.
  const [viewportRef, emblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: false,
    dragFree: !reducedMotion,
    duration: reducedMotion ? 0 : 25,
    loop: true,
    watchDrag: false,
  });
  const notifyScroll = useEffectEvent(onScroll);
  const notifySlidesInView = useEffectEvent(onSlidesInView);
  const stopInertia = useNaturalEmblaMotion(emblaApi, reducedMotion);

  useEffect(() => {
    if (!emblaApi) return;
    const handleScroll = () => notifyScroll();
    const handleSlidesInView = () =>
      notifySlidesInView(emblaApi.slidesInView());
    const handlePointerDown = () => setIsDragging(true);
    const handlePointerUp = () => setIsDragging(false);

    emblaApi
      .on("scroll", handleScroll)
      .on("slidesInView", handleSlidesInView)
      .on("pointerDown", handlePointerDown)
      .on("pointerUp", handlePointerUp)
      .on("settle", handlePointerUp)
      .on("reInit", handleSlidesInView);

    const initialFrame = window.requestAnimationFrame(handleSlidesInView);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      emblaApi
        .off("scroll", handleScroll)
        .off("slidesInView", handleSlidesInView)
        .off("pointerDown", handlePointerDown)
        .off("pointerUp", handlePointerUp)
        .off("settle", handlePointerUp)
        .off("reInit", handleSlidesInView);
    };
  }, [emblaApi]);

  function step(direction: "previous" | "next") {
    stopInertia();
    if (direction === "previous") emblaApi?.scrollPrev(reducedMotion);
    else emblaApi?.scrollNext(reducedMotion);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!emblaApi) return;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        event.preventDefault();
        step(event.key === "ArrowLeft" ? "previous" : "next");
        break;
      case "Home":
      case "End":
        event.preventDefault();
        stopInertia();
        emblaApi.scrollTo(
          event.key === "Home" ? 0 : emblaApi.slideNodes().length - 1,
          reducedMotion,
        );
    }
  }

  return { isDragging, onKeyDown, step, viewportRef };
}
