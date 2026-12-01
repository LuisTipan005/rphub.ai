import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { ChatRead, ChatCreate, ChatUpdate } from "../types/chat";
import type { MessageRead, MessageUpdate } from "../types/message";
import { usePaginatedList } from "./usePaginatedList";

interface ChatFilters {
  characterId?: string;
  personaId?: string;
  archived?: boolean;
  enabled?: boolean;
  pageSize?: number;
}

/** Tus chats, más recientes primero, paginados y filtrables por personaje y persona. */
export const useChats = ({ characterId, personaId, archived, enabled, pageSize }: ChatFilters = {}) =>
  usePaginatedList<ChatRead>(
    ["chats", "list"],
    "/chats/",
    { character_id: characterId, persona_id: personaId, archived: archived || undefined },
    { enabled, pageSize, staleTime: 30 * 1000 },
  );

export const useChat = (chatId: string) => {
  return useQuery<ChatRead>({
    queryKey: ["chats", chatId],
    queryFn: async () => {
      const res = await client.get(`/chats/${chatId}`);
      return res.data;
    },
    enabled: !!chatId,
    staleTime: 30 * 1000,
  });
};

export const useCreateChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: ChatCreate) => {
      const res = await client.post("/chats/", data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useChatMessages = (chatId: string, limit: number = 50, beforePosition?: number) => {
  return useQuery<MessageRead[]>({
    queryKey: ["chats", chatId, "messages", { limit, beforePosition }],
    queryFn: async () => {
      let url = `/chats/${chatId}/messages?limit=${limit}`;
      if (beforePosition !== undefined) {
        url += `&before_position=${beforePosition}`;
      }
      const res = await client.get(url);
      return res.data;
    },
    enabled: !!chatId,
    refetchOnMount: 'always',
    refetchInterval: query => beforePosition === undefined && query.state.data?.some(
      message => message.variants?.some(variant => variant.status === 'pending'),
    ) ? 2000 : false,
  });
};

export const useDeleteChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (chatId: string) => {
      const res = await client.delete(`/chats/${chatId}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useUpdateChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, data }: { chatId: string; data: ChatUpdate }) => {
      const res = await client.patch(`/chats/${chatId}`, data);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId] });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useArchiveChat = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (chatId: string) => {
      const res = await client.patch(`/chats/${chatId}/archive`);
      return res.data;
    },
    onSuccess: (_, chatId) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId] });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
    },
  });
};

export const useDeleteMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId }: { chatId: string; messageId: string }) => {
      const res = await client.delete(`/chats/${chatId}/messages/${messageId}`);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const useUpdateMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, data }: { chatId: string; messageId: string; data: MessageUpdate }) => {
      const res = await client.patch(`/chats/${chatId}/messages/${messageId}`, data);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const useActivateVariant = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, variantId }: { chatId: string; messageId: string, variantId: string }) => {
      const res = await client.patch(`/chats/${chatId}/messages/${messageId}/variant/${variantId}/activate`);
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};

export const usePinMessage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chatId, messageId, isPinned }: { chatId: string; messageId: string; isPinned: boolean }) => {
      const res = await client.patch(`/chats/${chatId}/messages/${messageId}/pin`, { is_pinned: isPinned });
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: ["chats", chatId, "messages"] });
    },
  });
};
