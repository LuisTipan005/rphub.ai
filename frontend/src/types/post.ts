import type { components } from "./api";

export interface PostRead {
  actions?: components["schemas"]["PostRead"]["actions"];
  id: string;
  character_id: string;
  post_type: 'status_update' | 'chronicle';
  content: string;
  source_chat_id?: string | null;
  created_at: string;
  like_count: number;
  user_has_liked: boolean;
  comment_count: number;
}

/** El personaje que publica, con lo justo para pintar una publicación del feed. */
export interface PostAuthor {
  id: string;
  name: string;
  avatar_url?: string | null;
  visibility: 'private' | 'unlisted' | 'public';
}

export interface FeedPost extends PostRead {
  character: PostAuthor;
}

export interface PostCommentRead {
  id: string;
  post_id: string;
  persona_id?: string | null;
  parent_comment_id?: string | null;
  content: string;
  is_bot_reply: boolean;
  created_at: string;
  persona_name?: string | null;
  persona_avatar_url?: string | null;
}

export interface PostCommentCreate {
  content: string;
  persona_id: string;
  chat_id: string;
}

export interface PostCreate {
  post_type?: string;
  model?: string;
  chat_id: string;
}
