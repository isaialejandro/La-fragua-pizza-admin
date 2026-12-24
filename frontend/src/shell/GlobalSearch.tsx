/**
 * The search box in the header.
 *
 * It searches the one thing there is to search: the ingredient catalogue.
 * Submitting navigates to that list with the term in the URL, which is where
 * the real filtering already lives -- so this is a shortcut to an existing
 * screen rather than a second search implementation.
 *
 * It is a `form`, so Enter submits it and a screen reader announces it as a
 * search landmark. A box that only reacts to a keypress handler is a box that
 * does nothing on a phone keyboard's "go".
 */

import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";
import { useT } from "@/i18n/context";

export function GlobalSearch() {
  const t = useT();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [term, setTerm] = useState("");

  // Nothing to search without the catalogue, and a box that refuses on submit
  // is worse than no box.
  if (!can("catalog.view_catalog")) return null;

  return (
    <form
      role="search"
      className="search header-search"
      style={{ flex: 1, maxWidth: "26rem" }}
      onSubmit={(event) => {
        event.preventDefault();
        const search = term.trim();
        void navigate({
          to: "/catalog/ingredients",
          search: search === "" ? {} : { search },
        });
      }}
    >
      <Icon name="search" size="1.05rem" />
      <input
        type="search"
        aria-label={t("search.global")}
        placeholder={t("search.globalPlaceholder")}
        value={term}
        onChange={(event) => setTerm(event.currentTarget.value)}
      />
    </form>
  );
}
