/**
 * The edit and delete buttons on a table row.
 *
 * One component so the permission question is asked once rather than per
 * screen: a user without the managing permission gets no buttons, not
 * disabled ones. A disabled button advertises a capability and then refuses
 * it, which reads as a fault rather than as "not yours".
 *
 * The server refuses the write regardless -- this only decides what is drawn
 * (ADR-0007).
 */

import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";
import { useT } from "@/i18n/context";

export interface RowActionsProps {
  /** The dotted permission that both actions require. */
  permission: string;
  /** The row's name, for the accessible label -- "Edit" alone says nothing. */
  name: string;
  onEdit: () => void;
  onDelete: () => void;
}

export function RowActions({ permission, name, onEdit, onDelete }: RowActionsProps) {
  const { can } = useAuth();
  const t = useT();

  if (!can(permission)) return null;

  return (
    <div className="acts">
      <button
        type="button"
        className="iconbtn"
        aria-label={`${t("action.edit")}: ${name}`}
        title={t("action.edit")}
        onClick={onEdit}
      >
        <Icon name="edit" />
      </button>
      <button
        type="button"
        className="iconbtn danger"
        aria-label={`${t("action.delete")}: ${name}`}
        title={t("action.delete")}
        onClick={onDelete}
      >
        <Icon name="trash" />
      </button>
    </div>
  );
}
