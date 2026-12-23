import { CATEGORY } from "./groupKinds";
import { GroupsPage, type GroupsPageProps } from "./GroupsPage";

export function CategoriesPage(props: GroupsPageProps) {
  return <GroupsPage kind={CATEGORY} {...props} />;
}
