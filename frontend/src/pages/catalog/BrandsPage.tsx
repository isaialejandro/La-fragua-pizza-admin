import { BRAND } from "./groupKinds";
import { GroupsPage, type GroupsPageProps } from "./GroupsPage";

export function BrandsPage(props: GroupsPageProps) {
  return <GroupsPage kind={BRAND} {...props} />;
}
