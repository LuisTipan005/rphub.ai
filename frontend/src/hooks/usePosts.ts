import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { PostRead, PostCommentRead, PostCommentCreate, PostCreate } from "../types/post";

// ── Posts ──────────────────────────────────────────────────────────────────

export const usePosts = (characterId: string | undefined) => {
  return useQuery<PostRead[]>({
    queryKey: ["posts", characterId],
    queryFn: async () => {
      if (!characterId) return [];
      const res = await client.get(`/characters/${characterId}/posts`);
      return res.data;
    },
    enabled: !!characterId,
    staleTime: 30 * 1000,
  });
};

export const useCreatePost = (characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: PostCreate) => {
      const res = await client.post(`/characters/${characterId}/posts`, {
        post_type: data.post_type ?? "status_update",
        model: data.model ?? "deepseek/deepseek-chat",
        chat_id: data.chat_id,
      });
      return res.data as PostRead;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
    },
  });
};

export const useDeletePost = (characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (postId: string) => {
      await client.delete(`/posts/${postId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
    },
  });
};

// ── Comments ───────────────────────────────────────────────────────────────

export const usePostComments = (postId: string | undefined) => {
  return useQuery<PostCommentRead[]>({
    queryKey: ["post_comments", postId],
    queryFn: async () => {
      if (!postId) return [];
      const res = await client.get(`/posts/${postId}/comments`);
      return res.data;
    },
    enabled: !!postId,
    staleTime: 30 * 1000,
  });
};

export const useAddComment = (postId: string, characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: PostCommentCreate) => {
      const res = await client.post(`/posts/${postId}/comments`, data);
      return res.data as PostCommentRead[];
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["post_comments", postId] });
      queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
    },
  });
};

export const useDeleteComment = (postId: string, characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: string) => {
      await client.delete(`/posts/${postId}/comments/${commentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["post_comments", postId] });
      queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
    },
  });
};

// ── Likes ──────────────────────────────────────────────────────────────────

export const useToggleLike = (postId: string, characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (currentlyLiked: boolean) => {
      if (currentlyLiked) {
        await client.delete(`/posts/${postId}/likes`);
      } else {
        await client.post(`/posts/${postId}/likes`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
    },
  });
};
