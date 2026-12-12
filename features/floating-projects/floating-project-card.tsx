"use client";

import type { ReactNode } from "react";

import type { FloatingProjectCardRole } from "@/features/floating-projects/config";

const cardLabels = { media: "preview", copy: "description", actions: "links" };

export function FloatingProjectCard({
  role,
  projectTitle,
  className,
  children,
}: {
  role: FloatingProjectCardRole;
  projectTitle: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`project-float-card ${className}`}
      data-floating-card-role={role}
      role="group"
      tabIndex={0}
      aria-label={`${projectTitle} ${cardLabels[role]}. Use arrow keys to move this card.`}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
    >
      {children}
    </div>
  );
}
