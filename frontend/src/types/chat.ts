import type { components } from "./api";

export type ChatRead = components["schemas"]["ChatRead"];
export type ChatCreate = components["schemas"]["ChatCreate"];
export interface ChatUpdate {
  model?: string;
  temperature?: number;
  persona_id?: string;
  current_objective?: string;
}

export type LLMModelConfig = components["schemas"]["LLMModelConfig"];
export type MessagePinUpdate = components["schemas"]["MessagePinUpdate"];

