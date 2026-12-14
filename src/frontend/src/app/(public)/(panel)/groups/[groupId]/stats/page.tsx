"use client";

import { GroupStatsView } from "../../../../../../features/groups/GroupStatsView";
import { useAppParams } from "../../../../../../routing/navigation";

export default function Page() {
  const { groupId = "" } = useAppParams();
  return <GroupStatsView groupId={groupId} />;
}
