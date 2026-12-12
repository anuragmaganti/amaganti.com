"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

import type {
  MediaShelfDefinition,
  MediaShelfItem,
} from "@/config/media/types";
import { getMediaArtworkSources } from "@/features/media-shelves/media-artwork";
import { decodeMediaArtwork } from "@/features/media-shelves/media-artwork-preloader";
import { NativeShelfRail } from "@/features/media-shelves/native-shelf-rail";
import { useMediaShelfCarousel } from "@/features/media-shelves/use-media-shelf-carousel";

const PRELOAD_NEIGHBOR_COUNT = 2;

function getNearbyItems(
  items: readonly MediaShelfItem[],
  visibleIndexes: readonly number[],
) {
  const indexes = new Set<number>();
  for (const visible of visibleIndexes) {
    for (
      let offset = -PRELOAD_NEIGHBOR_COUNT;
      offset <= PRELOAD_NEIGHBOR_COUNT;
      offset++
    ) {
      indexes.add((visible + offset + items.length) % items.length);
    }
  }
  return Array.from(indexes, (index) => items[index]);
}

const ShelfItem = memo(function ShelfItem({
  item,
  index,
  lifted,
}: {
  item: MediaShelfItem;
  index: number;
  lifted: boolean;
}) {
  const sources = getMediaArtworkSources(item);
  return (
    <li className="media-shelf__item" data-media-item-index={index}>
      <figure
        className="media-shelf__artwork"
        data-lifted={lifted || undefined}
      >
        {/* Keep the same geometry before and after a density variant loads. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="media-shelf__cover"
          src={sources.src}
          srcSet={sources.srcSet || undefined}
          width={item.artwork.width}
          height={item.artwork.height}
          style={{
            aspectRatio: `${item.artwork.width} / ${item.artwork.height}`,
          }}
          alt=""
          decoding="async"
          fetchPriority="low"
          loading="lazy"
          draggable={false}
        />
        <figcaption className="sr-only">
          {index + 1}. {item.title}
          {item.creator ? ` by ${item.creator}` : ""}
        </figcaption>
      </figure>
    </li>
  );
});

type Preview = { index: number; center: number };

function ShelfCaption({ center, title }: { center: number; title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const label = ref.current!;
    // Measure once on reveal, never on the carousel's animation frames.
    const display = label.parentElement!.getBoundingClientRect();
    const half = label.getBoundingClientRect().width / 2;
    const left = Math.max(half, Math.min(center, display.width - half));
    label.style.left = left + "px";
    label.style.setProperty(
      "--space-below",
      window.innerHeight - display.bottom + "px",
    );
  }, [center, title]);

  return (
    <span ref={ref} className="media-shelf__caption" aria-hidden>
      {title}
    </span>
  );
}

export function MediaShelf({
  shelf,
  nativeScrolling,
}: {
  shelf: MediaShelfDefinition;
  nativeScrolling: boolean;
}) {
  const headingId = `media-shelf-${shelf.id}-heading`;
  const instructionsId = `media-shelf-${shelf.id}-instructions`;
  const displayRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const clearPreview = () => setPreview(null);
  const { isDragging, onKeyDown, step, viewportRef } = useMediaShelfCarousel({
    onScroll: () => {
      if (preview) clearPreview();
    },
    onSlidesInView: (indexes) => {
      decodeMediaArtwork(getNearbyItems(shelf.items, indexes));
    },
  });

  function reveal(target: EventTarget, toggle: boolean) {
    const plate = (target as Element).closest<HTMLElement>(
      ".media-shelf__artwork",
    );
    if (!plate) return clearPreview();
    const index = Number(plate.parentElement!.dataset.mediaItemIndex);
    if (index === preview?.index) {
      if (toggle) clearPreview();
      return;
    }
    const rect = plate.getBoundingClientRect();
    const center =
      rect.left +
      rect.width / 2 -
      displayRef.current!.getBoundingClientRect().left;
    setPreview({ index, center });
  }

  useEffect(() => {
    if (!preview) return;
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!displayRef.current?.contains(event.target as Node)) clearPreview();
      },
      { signal, passive: true },
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") clearPreview();
      },
      { signal },
    );
    window.addEventListener("resize", clearPreview, { signal });
    window.addEventListener("scroll", clearPreview, { signal, passive: true });
    return () => controller.abort();
  }, [preview]);

  const items = shelf.items.map((item, index) => (
    <ShelfItem
      key={item.id}
      item={item}
      index={index}
      lifted={preview?.index === index}
    />
  ));

  return (
    <article
      className={`media-shelf media-shelf--${shelf.id}`}
      aria-labelledby={headingId}
      data-media-shelf={shelf.id}
    >
      <header className="media-shelf__header">
        <h3 className="media-shelf__title" id={headingId}>
          {shelf.label}
        </h3>
        {!nativeScrolling && (
          <div className="media-shelf__controls">
            {(["previous", "next"] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                aria-label={`${direction === "next" ? "Next" : "Previous"} ${shelf.label.toLowerCase()}`}
                onClick={() => step(direction)}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path
                    d={
                      direction === "next"
                        ? "m7.5 4.5 5.5 5.5-5.5 5.5"
                        : "M12.5 4.5 7 10l5.5 5.5"
                    }
                  />
                </svg>
              </button>
            ))}
          </div>
        )}
      </header>
      <div
        className="media-shelf__display"
        ref={displayRef}
        onPointerOver={(event) => {
          if (event.pointerType === "mouse" && !event.buttons && !isDragging) {
            reveal(event.target, false);
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") clearPreview();
        }}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse") clearPreview();
        }}
        onClick={(event) => {
          if (nativeScrolling) reveal(event.target, true);
        }}
        onScrollCapture={preview ? clearPreview : undefined}
      >
        <div className="media-shelf__slab" aria-hidden>
          <span className="media-shelf__surface" />
          <span className="media-shelf__front" />
        </div>
        {nativeScrolling ? (
          <NativeShelfRail
            headingId={headingId}
            instructionsId={instructionsId}
          >
            {items}
          </NativeShelfRail>
        ) : (
          <div
            ref={viewportRef}
            className="media-shelf__viewport"
            data-dragging={isDragging}
            role="region"
            tabIndex={0}
            aria-labelledby={headingId}
            aria-describedby={instructionsId}
            onKeyDown={onKeyDown}
          >
            <ol className="media-shelf__track" role="list">
              {items}
            </ol>
          </div>
        )}
        {preview && (
          <ShelfCaption
            key={preview.index}
            center={preview.center}
            title={shelf.items[preview.index].title}
          />
        )}
      </div>
      <p className="sr-only" id={instructionsId}>
        Swipe, drag, or use the left and right arrow keys to browse{" "}
        {shelf.items.length} titles. Home and End move to the first and last
        title.
      </p>
    </article>
  );
}
