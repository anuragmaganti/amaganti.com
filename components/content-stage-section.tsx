"use client";

import type { MotionValue } from "motion";
import { useTransform } from "motion/react";
import * as motion from "motion/react-m";
import { chapterSpan, storyStart, handoff } from "@/config/content-sections";

import {
  PortfolioSectionFrame,
  type SectionProps,
} from "@/components/portfolio-section-frame";
import type {
  ContentParagraph,
  ContentSectionEntry,
} from "@/config/content-sections";

function renderContentSegments(
  paragraph: ContentParagraph,
  pointerEvents: MotionValue<"auto" | "none">,
) {
  return paragraph.segments.map((segment, index) => {
    if (segment.type === "text") {
      return <span key={`${paragraph.id}-text-${index}`}>{segment.text}</span>;
    }

    return (
      <motion.a
        key={`${paragraph.id}-link-${index}`}
        className="content-stage-overlay__link"
        href={segment.href}
        target={segment.external ? "_blank" : undefined}
        rel={segment.external ? "noreferrer" : undefined}
        style={{ pointerEvents }}
      >
        {segment.text}
      </motion.a>
    );
  });
}

function ContentStageOverlay({
  content,
  sectionRange,
  progress,
}: {
  content: ContentSectionEntry;
  sectionRange: [number, number];
  progress: MotionValue<number>;
}) {
  return (
    <div className="content-stage-overlay" data-content-stage={content.id}>
      <div className="content-stage-overlay__copy">
        {content.paragraphs.map((paragraph, index) => (
          <ContentStageParagraph
            key={paragraph.id}
            paragraph={paragraph}
            progress={progress}
            sectionRange={sectionRange}
            index={index}
            last={index === content.paragraphs.length - 1}
          />
        ))}
      </div>
    </div>
  );
}
function ContentStageParagraph({
  paragraph,
  progress,
  sectionRange,
  index,
  last,
}: {
  paragraph: ContentParagraph;
  progress: MotionValue<number>;
  sectionRange: [number, number];
  index: number;
  last: boolean;
}) {
  const toGlobalProgress = (localProgress: number) =>
    sectionRange[0] + (sectionRange[1] - sectionRange[0]) * localProgress;

  const start = storyStart + index * chapterSpan;
  const end = start + chapterSpan;
  const half = (chapterSpan * handoff) / 2;
  const motionTimeline = [
    start + half,
    start + 2 * half,
    last ? end - half : end,
    last ? end : end + half,
  ].map(toGlobalProgress);
  const opacity = useTransform(progress, motionTimeline, [0, 1, 1, 0]);
  const pointerEvents = useTransform(opacity, (value) =>
    value > 0.5 ? "auto" : "none",
  );
  const visibility = useTransform(opacity, (value) =>
    value > 0.001 ? "visible" : "hidden",
  );
  const y = useTransform(progress, motionTimeline, [36, 0, 0, -32]);
  return (
    <motion.p style={{ opacity, visibility, y, pointerEvents }}>
      {renderContentSegments(paragraph, pointerEvents)}
    </motion.p>
  );
}

export function ParticleContentSection({
  section,
  content,
  progress,
  timeline,
}: SectionProps & { content: ContentSectionEntry }) {
  const headingId = `${section.id}-heading`;

  return (
    <PortfolioSectionFrame
      section={section}
      timeline={timeline}
      headingId={headingId}
    >
      <h2 className="sr-only" id={headingId}>
        {content.title}
      </h2>
      <ContentStageOverlay
        content={content}
        sectionRange={timeline.sectionRanges[section.id]}
        progress={progress}
      />
      <div className="section-sticky section-sticky--content" />
    </PortfolioSectionFrame>
  );
}
