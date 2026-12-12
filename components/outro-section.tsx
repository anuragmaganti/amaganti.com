"use client";

import type { MotionValue } from "motion";
import { useMotionTemplate, useTransform } from "motion/react";
import * as motion from "motion/react-m";

import {
  PortfolioSectionFrame,
  type SectionProps,
} from "@/components/portfolio-section-frame";
import { outroLinks } from "@/config/site";
import { getTimelineProgressPoint } from "@/lib/scene-timeline";

export function OutroSection({ section, progress, timeline }: SectionProps) {
  const headingId = `${section.id}-heading`;
  const revealStops = [
    getTimelineProgressPoint(timeline, section.id, 0.7),
    getTimelineProgressPoint(timeline, section.id, 0.84),
  ];

  return (
    <PortfolioSectionFrame
      section={section}
      timeline={timeline}
      headingId={headingId}
    >
      <h2 className="sr-only" id={headingId}>
        Contact
      </h2>
      <div className="section-sticky section-sticky--center">
        <div className="transform-stage transform-stage--outro">
          <OutroContactOverlay progress={progress} revealStops={revealStops} />
        </div>
      </div>
    </PortfolioSectionFrame>
  );
}

function OutroContactOverlay({
  progress,
  revealStops,
}: {
  progress: MotionValue<number>;
  revealStops: number[];
}) {
  const opacity = useTransform(progress, revealStops, [0, 1]);
  const visibility = useTransform(opacity, (value) =>
    value > 0.01 ? "visible" : "hidden",
  );
  const animationPlayState = useTransform(opacity, (value) =>
    value > 0.01 ? "running" : "paused",
  );
  const blur = useTransform(progress, revealStops, [10, 0]);
  const y = useTransform(progress, revealStops, [18, 0]);
  const filter = useMotionTemplate`blur(${blur}px)`;

  return (
    <div className="outro-contact-overlay-shell">
      <motion.div
        className="outro-contact-overlay"
        style={{ opacity, y, filter, visibility, animationPlayState }}
      >
        {outroLinks.map((item) => (
          <div
            key={item.label}
            className="outro-contact-overlay__item outro-contact-overlay__item--interactive"
          >
            <a
              className="outro-contact-label outro-contact-label--link"
              href={item.href}
              target={item.external ? "_blank" : undefined}
              rel={item.external ? "noreferrer" : undefined}
            >
              {item.label}
            </a>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
