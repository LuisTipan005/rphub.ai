import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { UserSettingsRead, UserSettingsUpdate } from "../types/user";

export const useSettings = () => {
  return useQuery<UserSettingsRead>({
    queryKey: ["settings"],
    queryFn: async () => {
      const res = await client.get("/users/me/settings");
      return res.data;
    },
  });
};

export const useUpdateSettings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: UserSettingsUpdate) => {
      const res = await client.patch("/users/me/settings", data);
      return res.data;
    },
    onSuccess: (newSettings) => {
      queryClient.setQueryData(["settings"], newSettings);
    },
  });
};

export const useUsage = () => {
  return useQuery<{ total_tokens_used: number }>({
    queryKey: ["usage"],
    queryFn: async () => {
      const res = await client.get("/users/me/usage");
      return res.data;
    },
  });
};
