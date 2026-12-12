type ProjectActionProps = {
  href: string;
  label: string;
  icon: "website" | "source";
};

export function ProjectActionLink({ href, label, icon }: ProjectActionProps) {
  return (
    <a
      className={`project-action project-action--${icon}`}
      href={href}
      draggable={false}
      target="_blank"
      rel="noreferrer"
    >
      <svg
        className="project-action__icon"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {icon === "website" ? (
          <path d="M5 19 19 5M6.5 5H19v12.5" />
        ) : (
          <>
            <rect
              x="1"
              y="1"
              width="22"
              height="22"
              rx="5.5"
              fill="currentColor"
              stroke="none"
            />
            <path
              d="m9 9-3 3 3 3m6-6 3 3-3 3"
              stroke="var(--control-surface)"
            />
          </>
        )}
      </svg>
      <span className="project-action__label">{label}</span>
    </a>
  );
}
