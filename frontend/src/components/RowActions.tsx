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

import { ActionIcon, Group, Tooltip } from "@mantine/core";

import { useAuth } from "@/auth/context";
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
    <Group gap={4} justify="flex-end" wrap="nowrap">
      <Tooltip label={t("action.edit")} withArrow>
        <ActionIcon
          variant="subtle"
          aria-label={`${t("action.edit")}: ${name}`}
          onClick={onEdit}
          style={{ minHeight: "var(--touch-min)", minWidth: "var(--touch-min)" }}
        >
          {/* A glyph, not an icon package: two buttons do not justify a
              dependency, and both carry a real accessible name. */}
          <span aria-hidden="true">✎</span>
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t("action.delete")} withArrow>
        <ActionIcon
          variant="subtle"
          color="chili"
          aria-label={`${t("action.delete")}: ${name}`}
          onClick={onDelete}
          style={{ minHeight: "var(--touch-min)", minWidth: "var(--touch-min)" }}
        >
          <span aria-hidden="true">🗑</span>
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}
