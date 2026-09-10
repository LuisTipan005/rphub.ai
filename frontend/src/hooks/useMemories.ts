import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { MemoryRead, MemoryCreate, MemoryUpdate } from "../types/memory";

export const useMemories = (chatId: string) => {
  return useQuery<MemoryRead[]>({
    queryKey: ["memories", chatId],
    queryFn: async () => {
      const response = await client.get(`/chats/${chatId}/memories`);
      return response.data;
    },
    enabled: !!chatId,
  });
};

export const useCreateMemory = (chatId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: MemoryCreate) => {
      const response = await client.post(`/chats/${chatId}/memories`, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories", chatId] });
    },
  });
};

export const useUpdateMemory = (chatId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ memoryId, data }: { memoryId: string; data: MemoryUpdate }) => {
      const response = await client.patch(`/chats/${chatId}/memories/${memoryId}`, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories", chatId] });
    },
  });
};

export const useDeleteMemory = (chatId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (memoryId: string) => {
      await client.delete(`/chats/${chatId}/memories/${memoryId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories", chatId] });
    },
  });
};
