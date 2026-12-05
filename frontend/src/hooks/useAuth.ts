import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client, restoreAccessToken, sessionConflictNotice } from "../lib/api/client";
import { useAuthStore } from "../store/authStore";
import type { UserRead } from "../types/user";

export const useAuth = () => {
  const status = useAuthStore((state) => state.status);
  const { data: user, error } = useQuery<UserRead | null>({
    queryKey: ["currentUser"],
    enabled: status === "loading",
    queryFn: async () => {
      const token = await restoreAccessToken();
      const auth = useAuthStore.getState();
      if (!token || auth.status !== "loading") return null;
      auth.setAccessToken(token);
      const response = await client.get<UserRead>("/users/me");
      return response.data;
    },
    retry: false,
  });

  useEffect(() => {
    const auth = useAuthStore.getState();
    if (auth.status !== "loading") return;

    if (user) {
      auth.setUser(user);
      auth.setStatus("authenticated");
    } else if (user === null || error) {
      auth.logout(sessionConflictNotice(error));
    }
  }, [user, error]);
};

export const useUpdateUserAvatar = () => {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      
      const res = await client.post("/users/me/avatar", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });
      return res.data;
    },
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(["currentUser"], updatedUser);
      setUser(updatedUser);
    },
  });
};

export const useUpdateProfile = () => {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  
  return useMutation({
    mutationFn: async (data: { username?: string, email?: string }) => {
      const res = await client.patch("/users/me", data);
      return res.data;
    },
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(["currentUser"], updatedUser);
      setUser(updatedUser);
    },
  });
};

export const useChangePassword = () => {
  return useMutation({
    mutationFn: async (data: { current_password: string, new_password: string }) => {
      const res = await client.patch("/auth/change-password", data);
      return res.data;
    },
  });
};
