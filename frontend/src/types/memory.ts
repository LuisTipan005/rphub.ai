export interface MemoryRead {
  id: string;
  chat_id: string;
  content: string;
  importance_level: number;
  created_at: string;
}

export interface MemoryCreate {
  content: string;
  importance_level?: number;
}

export interface MemoryUpdate {
  content?: string;
  importance_level?: number;
}
