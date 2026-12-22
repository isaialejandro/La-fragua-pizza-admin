/**
 * The wordmark: the flame mark beside the business name, in the display face.
 *
 * The mark is the template's own icon, drawn in the action colour, so the
 * brand and the icon set stay one family.
 */

import { Icon } from "@/components/icons/Icon";
import { useT } from "@/i18n/context";

export function Brand() {
  const t = useT();

  return (
    <div className="mark">
      <span aria-hidden="true" style={{ color: "var(--action)", display: "inline-flex" }}>
        <Icon name="flame" size="1.8rem" />
      </span>
      <span>
        {t("app.name")}
        <small>{t("app.subtitle")}</small>
      </span>
    </div>
  );
}
