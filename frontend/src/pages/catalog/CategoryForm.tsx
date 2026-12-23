import type { Category } from "@/api/queries";

import { GroupForm } from "./GroupForm";
import { CATEGORY } from "./groupKinds";

export interface CategoryFormProps {
  opened: boolean;
  category?: Category;
  onClose: () => void;
}

export function CategoryForm({ opened, category, onClose }: CategoryFormProps) {
  return <GroupForm kind={CATEGORY} opened={opened} row={category} onClose={onClose} />;
}
