import type { components } from "./api";

export type UserRead = components["schemas"]["UserRead"];
export type UserSettingsRead = components["schemas"]["UserSettingsRead"];
export type UserSettingsUpdate = components["schemas"]["UserSettingsUpdate"];

export interface UserUsageRead {
  total_tokens_used: number;
}
