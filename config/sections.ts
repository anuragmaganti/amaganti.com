import type { ContentSectionId } from "@/config/content-sections";
import {
  projects,
  type ProjectEntry,
  type ProjectSlug,
} from "@/config/projects";
import type { ScenePresetId } from "@/config/scene-presets";
import type { SceneTransitionEasing } from "@/lib/scene-types";

type SectionLayout =
  | "intro"
  | "transform"
  | "content"
  | "project"
  | "skills"
  | "media-shelves"
  | "outro";

type SectionRenderDefinition =
  | { type: "intro" }
  | { type: "content"; contentId: ContentSectionId }
  | { type: "particle-text"; touchHint?: string }
  | { type: "project-card"; projectSlug: ProjectSlug }
  | { type: "skills" }
  | { type: "outro" }
  | { type: "media-shelves" };

type SceneBeatDefinition = {
  key: string;
  presetId: ScenePresetId;
  durationWeight: number;
  transitionEasing: SceneTransitionEasing;
};

export type SectionDefinition = {
  id: string;
  layout: SectionLayout;
  render: SectionRenderDefinition;
  ariaLabel?: string;
  snapLocalProgress?: number;
  sceneBeats: readonly SceneBeatDefinition[];
};

function sceneBeat(
  key: string,
  presetId: ScenePresetId,
  durationWeight: number,
  transitionEasing: SceneTransitionEasing = "smooth",
): SceneBeatDefinition {
  return { key, presetId, durationWeight, transitionEasing };
}

function createProjectSection<const Project extends (typeof projects)[number]>(
  project: Project,
  nextProject: ProjectEntry | undefined,
): SectionDefinition & { id: Project["slug"] } {
  const currentPresetId: ScenePresetId = `project-${project.particlePreset}`;
  const nextPresetId: ScenePresetId = `project-${nextProject?.particlePreset ?? project.particlePreset}`;

  return {
    id: project.slug,
    layout: "project",
    render: { type: "project-card", projectSlug: project.slug },
    snapLocalProgress: 0,
    sceneBeats: [
      sceneBeat(`project:${project.slug}:hold`, currentPresetId, 70),
      sceneBeat(`project:${project.slug}:handoff`, currentPresetId, 25),
      sceneBeat(`project:${project.slug}:settle`, nextPresetId, 5),
    ],
  };
}

const finalProject = projects.at(-1);

if (!finalProject) {
  throw new Error(
    "At least one project is required to build the section registry.",
  );
}

export const sectionsBeforeProjects = [
  {
    id: "intro",
    layout: "intro",
    render: { type: "intro" },
    ariaLabel: "Point cloud introduction",
    sceneBeats: [sceneBeat("intro", "intro-face", 1)],
  },
  {
    id: "about-stage",
    layout: "content",
    render: { type: "content", contentId: "about-me" },
    ariaLabel: "About Me",
    snapLocalProgress: 0.3,
    sceneBeats: [
      sceneBeat("about-transform", "about-transform", 44),
      sceneBeat("about-title", "about-title", 112),
    ],
  },
  {
    id: "projects-stage",
    layout: "transform",
    render: { type: "particle-text", touchHint: "Hold a card to move it" },
    ariaLabel: "Projects",
    snapLocalProgress: 0.45,
    sceneBeats: [
      sceneBeat("projects-transform", "projects-transform", 50),
      sceneBeat("projects-hero", "projects-hero", 50),
      sceneBeat("projects-reveal", "projects-reveal", 100),
    ],
  },
] as const satisfies readonly SectionDefinition[];

const projectSections = projects.map((project, index) =>
  createProjectSection(project, projects[index + 1]),
);

export const sectionsAfterProjects = [
  {
    id: "skills-stage",
    layout: "skills",
    render: { type: "skills" },
    ariaLabel: "Skills",
    sceneBeats: [
      sceneBeat(
        `project:${finalProject.slug}:skills-handoff`,
        `project-${finalProject.particlePreset}`,
        8,
      ),
      sceneBeat("skills-ambient", "skills-ambient", 87),
      sceneBeat("skills-media-handoff", "skills-ambient", 5),
    ],
  },
  {
    id: "media-shelves-stage",
    layout: "media-shelves",
    render: { type: "media-shelves" },
    ariaLabel: "Favorite books, movies, and TV shows",
    sceneBeats: [
      sceneBeat("media-shelves-ambient", "media-shelves-ambient", 1),
    ],
  },
  {
    id: "outro",
    layout: "outro",
    render: { type: "outro" },
    ariaLabel: "Contact links",
    sceneBeats: [
      sceneBeat(
        "media-shelves-to-contact",
        "media-shelves-ambient",
        68,
        "direct",
      ),
      sceneBeat("contact", "outro-face", 32),
    ],
  },
] as const satisfies readonly SectionDefinition[];

export const portfolioSections = [
  ...sectionsBeforeProjects,
  ...projectSections,
  ...sectionsAfterProjects,
] as const satisfies readonly SectionDefinition[];

export type SectionId = (typeof portfolioSections)[number]["id"];
