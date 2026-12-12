import type { MotionValue } from "motion";
import type { CSSProperties, ReactNode, Ref } from "react";

import type { SectionDefinition } from "@/config/sections";
import type { SceneTimeline } from "@/lib/scene-types";

export type SectionProps = {
  section: SectionDefinition;
  timeline: SceneTimeline;
  progress: MotionValue<number>;
};

type FrameProps = Pick<SectionProps, "section" | "timeline"> & {
  children: ReactNode;
  headingId?: string;
  ref?: Ref<HTMLElement>;
  style?: CSSProperties;
};

// The measured section, its accessible name and its snap point must refer to
// the same element, including when a short layout expands beyond one screen.
export function PortfolioSectionFrame({
  section,
  timeline,
  children,
  headingId,
  ref,
  style,
}: FrameProps) {
  const [start, end] = timeline.sectionRanges[section.id];
  return (
    <section
      ref={ref}
      id={section.id}
      className={`scroll-section scroll-section--${section.layout}`}
      style={style}
      aria-labelledby={headingId}
      aria-label={headingId ? undefined : section.ariaLabel}
      data-portfolio-section-id={section.id}
      data-timeline-start={start}
      data-timeline-end={end}
    >
      {section.snapLocalProgress !== undefined && (
        <span
          className="section-snap-anchor"
          aria-hidden
          style={{ top: `${section.snapLocalProgress * 100}%` }}
        />
      )}
      {children}
    </section>
  );
}
