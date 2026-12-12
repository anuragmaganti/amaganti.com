"use client";

import type { MotionValue } from "motion";
import { motion, useTransform } from "motion/react";
import { type CSSProperties, useRef } from "react";

import {
  getSectionTimelineAttributes,
  SectionSnapAnchor,
} from "@/components/portfolio-section-frame";
import { ProjectMedia } from "@/components/project-media";
import type { ProjectEntry } from "@/config/projects";
import type { SectionDefinition } from "@/config/sections";
import {
  createProjectImageSizingVariables,
  FloatingProjectCard,
  ProjectActionLink,
  useFloatingProjectStage,
} from "@/features/floating-projects";
import type { SceneTimeline } from "@/lib/scene-types";

export function ProjectCardSection({
  project,
  section,
  progress,
  timeline,
}: {
  project: ProjectEntry;
  section: SectionDefinition;
  progress: MotionValue<number>;
  timeline: SceneTimeline;
}) {
  const arenaRef = useRef<HTMLDivElement>(null);
  const [sectionStart, sectionEnd] = timeline.sectionRanges[section.id];
  // The shared scene progress is already spring-smoothed. Only the media
  // transform needs to animate, so text and panel shadows stay rasterized.
  const mediaScale = useTransform(
    progress,
    [0.04, 0.24, 0.78, 0.98].map(
      (p) => sectionStart + p * (sectionEnd - sectionStart),
    ),
    [1.01, 1.05, 1.05, 1.01],
  );
  const titleId = `${project.slug}-title`;
  const imageSizingStyle = createProjectImageSizingVariables(
    project.video?.posterSrc.width ?? project.imageSrc.width,
    project.video?.posterSrc.height ?? project.imageSrc.height,
  ) as CSSProperties;
  useFloatingProjectStage({
    stageId: project.slug,
    layoutPreset: project.floatingLayout,
    arenaRef,
  });

  return (
    <section
      id={section.id}
      className="scroll-section scroll-section--project"
      aria-labelledby={titleId}
      {...getSectionTimelineAttributes(section, timeline)}
    >
      <SectionSnapAnchor section={section} />
      <div className="section-sticky section-sticky--project">
        <article className="project-float-stage" aria-labelledby={titleId}>
          <div className="project-float-arena" ref={arenaRef}>
            <FloatingProjectCard
              role="media"
              projectTitle={project.title}
              className="project-float-card--media"
            >
              <div className="project-card__media" style={imageSizingStyle}>
                <motion.div
                  className="project-card__media-inner"
                  style={{ scale: mediaScale }}
                >
                  <ProjectMedia project={project} />
                </motion.div>
              </div>
            </FloatingProjectCard>

            <FloatingProjectCard
              role="copy"
              projectTitle={project.title}
              className="project-float-card--copy"
            >
              <div className="project-card__scroll">
                <div className="project-headline">
                  <h2 id={titleId}>{project.title}</h2>
                  <p className="project-card__summary">{project.summary}</p>
                </div>

                <dl className="project-proofs">
                  {project.proofs.map((proof) => (
                    <div key={proof.label} className="project-proof">
                      <dt>{proof.label}</dt>
                      <dd>{proof.body}</dd>
                    </div>
                  ))}
                </dl>

                <ul
                  className="project-technologies"
                  aria-label={`${project.title} technologies`}
                >
                  {project.technologies.map((technology) => (
                    <li key={technology}>{technology}</li>
                  ))}
                </ul>
              </div>
            </FloatingProjectCard>

            <FloatingProjectCard
              role="actions"
              projectTitle={project.title}
              className="project-float-card--actions"
            >
              <div className="project-card__actions">
                {project.href && project.linkLabel ? (
                  <ProjectActionLink
                    href={project.href}
                    label={project.linkLabel}
                    icon="website"
                  />
                ) : null}
                {project.githubHref ? (
                  <ProjectActionLink
                    href={project.githubHref}
                    label="View Source"
                    icon="source"
                  />
                ) : null}
              </div>
            </FloatingProjectCard>
          </div>
        </article>
      </div>
    </section>
  );
}
