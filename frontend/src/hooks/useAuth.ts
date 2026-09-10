import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import { useAuthStore } from "../store/authStore";
import type { UserRead } from "../types/user";

export const useAuth = () => {
  const setStatus = useAuthStore((state) => state.setStatus);
  const setUser = useAuthStore((state) => state.setUser);
  
  const { data: user, isLoading, error } = useQuery<UserRead>({
    queryKey: ["currentUser"],
    queryFn: async () => {
      const response = await client.get("/users/me");
      return response.data;
    },
    retry: false, // Don't retry auth queries, if it fails after interceptor tries to refresh, we are out
    staleTime: 30 * 1000,
  });

  // Sync state with Zustand
  useEffect(() => {
    if (user && useAuthStore.getState().user?.id !== user.id) {
      setUser(user);
      setStatus("authenticated");
    }

    if (error && useAuthStore.getState().status !== "unauthenticated") {
      setStatus("unauthenticated");
    }
  }, [user, error, setUser, setStatus]);

  return { user, isLoading, error };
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
