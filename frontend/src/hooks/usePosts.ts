import { queryOptions, useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { FeedPost, PostRead, PostCommentRead, PostCommentCreate, PostCreate } from "../types/post";
import { usePaginatedList } from "./usePaginatedList";

// ── Posts ──────────────────────────────────────────────────────────────────

export const characterPostsOptions = (characterId: string | undefined) =>
  queryOptions({
    queryKey: ["posts", characterId],
    queryFn: async () => {
      if (!characterId) return [];
      const res = await client.get<PostRead[]>(`/characters/${characterId}/posts`);
      return res.data;
    },
    enabled: !!characterId,
    staleTime: 30 * 1000,
  });

export const usePosts = (characterId: string | undefined) => useQuery(characterPostsOptions(characterId));

/**
 * El feed: publicaciones de todos los personajes, más nuevas primero, en una sola petición
 * por página. `mine` deja solo las de tus personajes.
 */
export const useFeed = ({ mine }: { mine?: boolean } = {}) =>
  usePaginatedList<FeedPost>(["posts", "feed"], "/posts/feed", { mine: mine || undefined }, { staleTime: 30 * 1000 });

/** Un cambio en un post se ve en la ficha del personaje y en el feed. */
const invalidatePosts = (queryClient: QueryClient, characterId: string) => {
  queryClient.invalidateQueries({ queryKey: ["posts", characterId] });
  queryClient.invalidateQueries({ queryKey: ["posts", "feed"] });
};

export const useCreatePost = (characterId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: PostCreate) => {
      const res = await client.post(`/characters/${characterId}/posts`, {
        post_type: data.post_type ?? "status_update",
        model: data.model,
        chat_id: data.chat_id,
      });
      return res.data as PostRead;
    },
    onSuccess: () => {
      invalidatePosts(queryClient, characterId);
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
      invalidatePosts(queryClient, characterId);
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
      invalidatePosts(queryClient, characterId);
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
      invalidatePosts(queryClient, characterId);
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
      invalidatePosts(queryClient, characterId);
    },
  });
};
