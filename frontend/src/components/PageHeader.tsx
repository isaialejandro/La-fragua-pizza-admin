/**
 * The block every screen starts with: where you are, what this is, and the
 * actions that belong to the whole screen.
 *
 * One component rather than a header hand-assembled per page, because the
 * eyebrow / title / count / actions arrangement was already repeated twice in
 * the catalogue and would have been repeated nine more times here.
 *
 * The rule beneath the title is the editorial device that carries the whole
 * look: a short heavy stroke under the heading, a hairline across the rest of
 * the measure. It is decorative, so it is `aria-hidden`.
 *
 * It renders a `div`, not a `<header>`: the site banner is the only banner
 * landmark, and a second one makes "jump to header" ambiguous. The `h1`
 * carries the structure.
 *
 * The breadcrumb trail is deliberately *not* here. It describes where you are
 * in the application, which is the shell's business -- drawing it per page
 * would mean every page component needed a router to render, including in a
 * test that only cares about a table.
 */

import type { ReactNode } from "react";

import { PreviewBadge } from "./PreviewBadge";

export interface PageHeaderProps {
  title: string;
  /** Small uppercase line above the title: the section it belongs to. */
  eyebrow?: string;
  /** One quiet line under the title -- a count, a date range, a hint. */
  caption?: string;
  /** Screen-level actions, right-aligned. Already permission-filtered. */
  actions?: ReactNode;
  /** Marks a screen that is running on placeholder data. */
  /** "partly": some panels on the screen are real. */
  preview?: boolean | "partly";
}

export function PageHeader({ title, eyebrow, caption, actions, preview }: PageHeaderProps) {
  return (
    <div className="page-head masthead">
      <div className="titles">
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}

        <div className="title-row">
          <h1>{title}</h1>
          {preview ? <PreviewBadge partly={preview === "partly"} /> : null}
        </div>

        {caption ? <p className="muted">{caption}</p> : null}
      </div>

      {actions ? <div className="acts">{actions}</div> : null}
    </div>
  );
}
