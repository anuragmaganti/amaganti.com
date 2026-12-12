"use client";

import {
  domAnimation,
  LazyMotion,
  MotionConfig,
  useSpring,
  useTransform,
} from "motion/react";
import * as motion from "motion/react-m";
import dynamic from "next/dynamic";
import { useMemo, useRef, type ReactElement } from "react";

import { ParticleContentSection } from "@/components/content-stage-section";
import {
  INTRO_CHROME_DELAY,
  INTRO_LOAD_EASE,
  INTRO_SCENE_DELAY,
  IntroSection,
} from "@/components/intro-section";
import { OutroSection } from "@/components/outro-section";
import {
  PortfolioSectionFrame,
  type SectionProps,
} from "@/components/portfolio-section-frame";
import { ProjectCardSection } from "@/components/project-card-section";
import { SkillsSection } from "@/components/skills-section";
import { ThemeToggle } from "@/components/theme-toggle";
import { contentSectionsById } from "@/config/content-sections";
import { projectsBySlug } from "@/config/projects";
import { portfolioSections } from "@/config/sections";
import { MediaShelvesSection } from "@/features/media-shelves/media-shelves-section";
import { usePointCloudSource } from "@/hooks/use-point-cloud-source";
import {
  useMeasuredSceneTimeline,
  usePortfolioScrollProgress,
} from "@/hooks/use-portfolio-timeline";
import { getTimelineProgressPoint } from "@/lib/scene-timeline";

const SceneCanvas = dynamic(
  () =>
    import("@/components/scene-canvas").then((module) => module.SceneCanvas),
  {
    ssr: false,
    loading: () => <div className="scene-placeholder" aria-hidden />,
  },
);

function PortfolioScene(props: Pick<SectionProps, "timeline" | "progress">) {
  // Fetch the scan in parallel with the renderer. Keep the response update
  // local to the scene so it doesn't re-render every section.
  const positions = usePointCloudSource();
  return <SceneCanvas {...props} positions={positions} />;
}

export default function PortfolioExperience() {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <PortfolioContent />
      </LazyMotion>
    </MotionConfig>
  );
}

function PortfolioContent() {
  const shellRef = useRef<HTMLDivElement>(null);
  const scrollYProgress = usePortfolioScrollProgress(shellRef);
  const timeline = useMeasuredSceneTimeline(shellRef);
  const sceneProgress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 24,
    mass: 0.24,
  });
  const introBackdropStops = useMemo(
    () =>
      [
        getTimelineProgressPoint(timeline, "intro", 0),
        getTimelineProgressPoint(timeline, "about-stage", 0.3),
        getTimelineProgressPoint(timeline, "about-stage", 0.58),
        getTimelineProgressPoint(timeline, "about-stage", 0.92),
      ] as [number, number, number, number],
    [timeline],
  );
  const meterScale = useTransform(sceneProgress, [0, 1], [0.08, 1]);
  const introBackdropOpacity = useTransform(
    sceneProgress,
    introBackdropStops,
    [1, 1, 0.18, 0],
  );

  return (
    <div className="portfolio-shell" ref={shellRef}>
      <motion.div
        className="intro-backdrop"
        aria-hidden
        style={{ opacity: introBackdropOpacity }}
      />

      <motion.div
        className="scene-frame"
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{
          delay: INTRO_SCENE_DELAY,
          duration: 1.08,
          ease: INTRO_LOAD_EASE,
        }}
      >
        <PortfolioScene progress={sceneProgress} timeline={timeline} />
      </motion.div>

      <motion.div
        className="site-chrome"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{
          delay: INTRO_CHROME_DELAY,
          duration: 0.72,
          ease: INTRO_LOAD_EASE,
        }}
      >
        <div className="scroll-meter-shell" aria-hidden>
          <motion.span
            className="scroll-meter"
            style={{ scaleX: meterScale }}
          />
        </div>
      </motion.div>

      <ThemeToggle />

      <main className="page-stage" id="main-content">
        {portfolioSections.map((section) => (
          <PortfolioSectionRenderer
            key={section.id}
            section={section}
            progress={sceneProgress}
            timeline={timeline}
          />
        ))}
      </main>
    </div>
  );
}

function PortfolioSectionRenderer(props: SectionProps): ReactElement {
  const { render } = props.section;
  switch (render.type) {
    case "intro":
      return <IntroSection {...props} />;
    case "content":
      return (
        <ParticleContentSection
          {...props}
          content={contentSectionsById[render.contentId]}
        />
      );
    case "particle-text":
      return <SceneStageSection {...props} touchHint={render.touchHint} />;
    case "project-card":
      return (
        <ProjectCardSection
          {...props}
          project={projectsBySlug[render.projectSlug]}
        />
      );
    case "skills":
      return <SkillsSection {...props} />;
    case "media-shelves":
      return <MediaShelvesSection {...props} />;
    case "outro":
      return <OutroSection {...props} />;
  }
}

function SceneStageSection({
  section,
  progress,
  timeline,
  touchHint,
}: SectionProps & { touchHint?: string }) {
  const headingId = `${section.id}-heading`;
  const [start, end] = timeline.sectionRanges[section.id];
  const hintOpacity = useTransform(
    progress,
    [0.22, 0.3, 0.48, 0.55].map((p) => start + p * (end - start)),
    [0, 1, 1, 0],
  );

  return (
    <PortfolioSectionFrame
      section={section}
      timeline={timeline}
      headingId={headingId}
    >
      <h2 className="sr-only" id={headingId}>
        {section.ariaLabel ?? section.id}
      </h2>
      {touchHint && (
        <motion.p
          className="transform-touch-hint"
          style={{ opacity: hintOpacity }}
        >
          {touchHint}
        </motion.p>
      )}
      <div className="section-sticky section-sticky--center">
        <div className="transform-stage" />
      </div>
    </PortfolioSectionFrame>
  );
}
