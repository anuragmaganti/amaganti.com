"use client";

import { useEffect, useRef, useState } from "react";
import type { ContactId } from "@/lib/sculptures/motion";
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

  const [active, setActive] = useState<ContactId | null>(null);
  const [hint, setHint] = useState(true);
  const timer = useRef<number | undefined>(undefined);
  const focused = useRef<ContactId | null>(null);
  function select(id: ContactId | null, delay = 0) {
    clearTimeout(timer.current);
    const apply = () => {
      timer.current = undefined;
      setActive(id);
      window.dispatchEvent(
        new CustomEvent("portfolio-contact", { detail: id }),
      );
    };
    if (delay) timer.current = window.setTimeout(apply, delay);
    else apply();
  }
  useEffect(() => {
    let previous = progress.get();
    const unsubscribe = progress.on("change", (value) => {
      if (previous < revealStops[0] && value >= revealStops[0]) {
        try {
          if (sessionStorage.getItem("portrait-tapped")) setHint(false);
        } catch {}
      }
      if (
        previous >= revealStops[0] &&
        value < previous &&
        (active || timer.current !== undefined)
      ) {
        focused.current = null;
        select(null);
      }
      previous = value;
    });
    return () => {
      unsubscribe();
      clearTimeout(timer.current);
    };
  }, [progress, active, revealStops]);
  function cycle() {
    setHint(false);
    try {
      sessionStorage.setItem("portrait-tapped", "1");
    } catch {}
    const index = outroLinks.findIndex((link) => link.id === active);
    select(outroLinks[index + 1]?.id ?? null);
  }
  const blur = useTransform(progress, revealStops, [10, 0]);
  const y = useTransform(progress, revealStops, [18, 0]);
  const filter = useMotionTemplate`blur(${blur}px)`;

  return (
    <div className="outro-contact-overlay-shell">
      <motion.button
        type="button"
        className="portrait-cycle"
        style={{ opacity, visibility }}
        onClick={cycle}
        aria-label="Show next particle sculpture"
      >
        {hint && <span>Tap to transform</span>}
      </motion.button>
      <motion.div
        className="outro-contact-overlay"
        style={{ opacity, y, filter, visibility }}
      >
        {outroLinks.map((item) => (
          <div
            key={item.label}
            className="outro-contact-overlay__item outro-contact-overlay__item--interactive"
          >
            <a
              className="outro-contact-label outro-contact-label--link"
              data-sculpture={active === item.id ? "active" : undefined}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") select(item.id, 30);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") select(focused.current, 120);
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) {
                  focused.current = item.id;
                  select(item.id);
                }
              }}
              onBlur={() => {
                focused.current = null;
                select(null, 120);
              }}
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
