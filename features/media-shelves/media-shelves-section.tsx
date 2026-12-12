"use client";

import { useRef } from "react";

import {
  PortfolioSectionFrame,
  type SectionProps,
} from "@/components/portfolio-section-frame";
import { mediaShelves } from "@/config/media-shelves";
import { useStagedMediaArtworkPreload } from "@/features/media-shelves/media-artwork-preloader";
import { MediaShelf } from "@/features/media-shelves/media-shelf";
import { TOUCH_PRIMARY_QUERY, useMediaQuery } from "@/hooks/use-media-query";

export function MediaShelvesSection({ section, timeline }: SectionProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const headingId = `${section.id}-heading`;

  const nativeScrolling = useMediaQuery(TOUCH_PRIMARY_QUERY);
  useStagedMediaArtworkPreload(stageRef, mediaShelves, nativeScrolling);

  return (
    <PortfolioSectionFrame
      section={section}
      timeline={timeline}
      headingId={headingId}
    >
      <h2 className="sr-only" id={headingId}>
        {section.ariaLabel ?? "Media shelves"}
      </h2>
      <div ref={stageRef} className="media-shelves-stage">
        {mediaShelves.map((shelf) => (
          <MediaShelf
            key={shelf.id}
            shelf={shelf}
            nativeScrolling={nativeScrolling}
          />
        ))}
      </div>
    </PortfolioSectionFrame>
  );
}
