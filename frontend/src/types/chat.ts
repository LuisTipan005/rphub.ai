import type { components } from "./api";

export type ChatRead = components["schemas"]["ChatRead"];
export type ChatListRead = components["schemas"]["ChatListRead"];
type ChatCreateSchema = components["schemas"]["ChatCreate"];
// model y temperature tienen valor por defecto en el backend (modelo por defecto y temperatura recomendada)
export type ChatCreate = Omit<ChatCreateSchema, "model" | "temperature"> & Partial<Pick<ChatCreateSchema, "model" | "temperature">>;
export interface ChatUpdate {
  model?: string;
  temperature?: number;
  persona_id?: string;
  current_objective?: string;
}

export type LLMModelConfig = components["schemas"]["LLMModelConfig"];
export type MessagePinUpdate = components["schemas"]["MessagePinUpdate"];

