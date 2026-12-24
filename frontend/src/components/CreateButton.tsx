/**
 * The "+" beside a select that points at master data (ADR-0012).
 *
 * Drawn only for someone allowed to create that record; the server enforces it.
 */

import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";

export function CreateButton({
  permission,
  label,
  onClick,
}: {
  permission: string;
  label: string;
  onClick: () => void;
}) {
  const { can } = useAuth();
  if (!can(permission)) return null;

  return (
    <button type="button" className="iconbtn" aria-label={label} title={label} onClick={onClick}>
      <Icon name="plus" />
    </button>
  );
}
