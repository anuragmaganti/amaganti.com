type ContentTextSegment = {
  type: "text";
  text: string;
};

type ContentLinkSegment = {
  type: "link";
  text: string;
  href: string;
  external?: boolean;
};

export type ContentParagraph = {
  id: string;
  segments: readonly (ContentTextSegment | ContentLinkSegment)[];
};

export type ContentSectionEntry = {
  id: string;
  title: string;
  exit: number;
  paragraphs: readonly ContentParagraph[];
};

const contentSections = [
  {
    id: "about-me",
    title: "About Me",
    exit: 0.82,
    paragraphs: [
      {
        id: "systems",
        segments: [
          {
            type: "text",
            text: "I fell in love with interconnected systems as a researcher in cell biology and cancer, where I saw delicate molecular interactions ripple outward and shape the behavior of cellular systems.",
          },
        ],
      },
      {
        id: "software",
        segments: [
          {
            type: "text",
            text: "That same fascination drew me to software engineering. I spent two years building ",
          },
          {
            type: "link",
            text: "NuoPact",
            href: "https://www.nuopact.com/",
            external: true,
          },
          {
            type: "text",
            text: ", a software startup in digital asset markets.",
          },
        ],
      },
      {
        id: "curiosity",
        segments: [
          {
            type: "text",
            text: "Today I build full-stack applications at EOG Resources, where I’m learning the oil and gas business firsthand.",
          },
        ],
      },
      {
        id: "compute",
        segments: [
          {
            type: "text",
            text: "I’m especially interested in how our energy systems will deliver the power AI needs as demand for compute grows.",
          },
        ],
      },
    ],
  },
] as const satisfies readonly ContentSectionEntry[];

export type ContentSectionId = (typeof contentSections)[number]["id"];

export const contentSectionsById = contentSections.reduce<
  Record<ContentSectionId, ContentSectionEntry>
>(
  (index, section) => {
    index[section.id] = section;
    return index;
  },
  {} as Record<ContentSectionId, ContentSectionEntry>,
);

export const storyStart = 0.1;
export const chapterSpan =
  (contentSectionsById["about-me"].exit - storyStart) /
  contentSectionsById["about-me"].paragraphs.length;
export const handoff = 0.45;
