import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateGroup, type GroupResponse, type UpdateGroupRequest } from "../api/groups";
import { GROUP_KEY } from "./useGroupDetails";

/** Changes some of a group's settings; the omitted ones keep their value.
 * Resolves once the group is read again; rejects with the API error. */
export function useUpdateGroup(): (group: GroupResponse, patch: Partial<UpdateGroupRequest>) => Promise<void> {
  const queryClient = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationFn: ({ group, patch }: { group: GroupResponse; patch: Partial<UpdateGroupRequest> }) =>
      updateGroup(group.id, { name: group.name, ...patch }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [GROUP_KEY] }),
  });
  return async (group, patch) => {
    await mutateAsync({ group, patch });
  };
}
